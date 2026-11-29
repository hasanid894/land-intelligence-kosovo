import assert from "node:assert/strict";
import {
  evaluateParcel,
  rankParcels,
} from "../../../src/lib/scoring/evaluate.ts";
import type { Parcel, SearchCriteria } from "../../../src/lib/scoring/types.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { explainWithGemini, GeminiError } from "./gemini.ts";
import { createHandler, DISCLAIMER } from "./handler.ts";
import { createConfiguredHandler } from "./index.ts";
import { buildContext } from "./prompt.ts";
import { createParcelStore } from "./supabase.ts";
import { validateRequest } from "./validation.ts";

const id = "d71ac8c1-846e-4b63-9ccc-6ea60ef17105";
const token = "header.payload.signature";
const criteria: SearchCriteria = {
  investmentType: "Residential",
  location: "Mitrovica",
  minAreaM2: 500,
  maxBudgetEur: 60_000,
};
const parcel: Parcel = {
  id,
  name: "Private fixture name",
  location: criteria.location,
  area_m2: 1000,
  price_eur: 32000,
  is_demo: true,
  zoning: "banesore",
  road_access: "asfalt",
  road_ownership: "private",
  has_water: null,
  has_electricity: true,
  has_sewage: false,
  building_coefficient: 1.2,
  distance_center_km: 2,
  distance_essential_services_km: 1,
  distance_public_transport_km: null,
  slope_percentage: 8,
  noise_level: "mesatare",
  ownership_status: "i_panjohur",
  has_legal_encumbrance: null,
  flood_risk: "i_ulet",
  environmental_risk: "i_ulet",
  source: "Private fixture source",
  verification_status: "sintetike",
};
const input = { parcelId: id, criteria };
const explanation = {
  summary: "This synthetic parcel needs verification.",
  strengths: ["The area exceeds the requested minimum."],
  concerns: ["Road ownership is private."],
  verificationSteps: ["Verify access rights."],
};

function request(
  payload: unknown = input,
  headers = { Authorization: `Bearer ${token}` },
) {
  return new Request("https://example.test/parcel-analysis", {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
}

function neverCalled(): never {
  assert.fail("Unexpected dependency call");
}

Deno.test("request contract accepts valid criteria and rejects forged fields and invalid values", () => {
  assert.deepEqual(validateRequest(input), input);
  for (
    const invalid of [
      null,
      [],
      {},
      { ...input, score: 90 },
      { ...input, parcelId: "not-a-uuid" },
      { ...input, criteria: { ...criteria, eligible: true } },
      { ...input, criteria: { ...criteria, investmentType: "Other" } },
      { ...input, criteria: { ...criteria, location: "  " } },
      { ...input, criteria: { ...criteria, minAreaM2: 0 } },
      { ...input, criteria: { ...criteria, minAreaM2: 0.5 } },
      { ...input, criteria: { ...criteria, maxBudgetEur: "60000" } },
      { ...input, criteria: { ...criteria, maxBudgetEur: Infinity } },
    ]
  ) assert.equal(validateRequest(invalid), null);
});

Deno.test("handles CORS and rejects unsupported methods and API-key-only requests", async () => {
  const handler = createHandler({
    authenticate: neverCalled,
    findParcel: neverCalled,
    explain: neverCalled,
  });
  const preflight = await handler(
    new Request("https://example.test", { method: "OPTIONS" }),
  );
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(
    (await handler(new Request("https://example.test"))).status,
    405,
  );
  const keyOnly = new Request("https://example.test", {
    method: "POST",
    headers: { apikey: "sb_publishable_example" },
  });
  assert.equal((await handler(keyOnly)).status, 401);
});

Deno.test("rejects invalid auth and invalid JSON before lookup", async () => {
  const handler = createHandler({
    authenticate: async () => null,
    findParcel: neverCalled,
    explain: neverCalled,
  });
  assert.equal((await handler(request())).status, 401);
  const authenticated = createHandler({
    authenticate: async () => id,
    findParcel: neverCalled,
    explain: neverCalled,
  });
  assert.equal(
    (await authenticated(request({ ...input, score: 100 }))).status,
    400,
  );
  assert.equal(
    (await authenticated(request({ location: "a".repeat(4096) }))).status,
    400,
  );
  assert.equal(
    (await authenticated(
      new Request("https://example.test", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: "{",
      }),
    )).status,
    400,
  );
});

Deno.test("rejects invisible and non-synthetic parcels and checks all search filters", async () => {
  for (
    const [row, status] of [
      [null, 404],
      [{ ...parcel, is_demo: false }, 404],
      [{ ...parcel, verification_status: "e_deklaruar" }, 404],
      [{ ...parcel, location: "Peja" }, 422],
      [{ ...parcel, price_eur: 61_000 }, 422],
      [{ ...parcel, area_m2: 499 }, 422],
    ] as const
  ) {
    const handler = createHandler({
      authenticate: async () => id,
      findParcel: async () => row,
      explain: neverCalled,
    });
    assert.equal((await handler(request())).status, status);
  }
});

Deno.test("uses Supabase Auth and queries RLS with the same bearer token", async () => {
  const fetcher: typeof fetch = async (url, init) => {
    const address = new URL(String(url));
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("apikey"), "public-fixture-key");
    assert.equal(headers.get("Authorization"), `Bearer ${token}`);
    if (address.pathname === "/auth/v1/user") {
      return Response.json({ id, role: "authenticated" });
    }
    assert.equal(address.pathname, "/rest/v1/parcels");
    assert.equal(address.searchParams.get("id"), `eq.${id}`);
    assert.equal(address.searchParams.get("is_demo"), "eq.true");
    assert.equal(
      address.searchParams.get("verification_status"),
      "eq.sintetike",
    );
    return Response.json([]);
  };
  const store = createParcelStore(
    "https://example.test",
    "public-fixture-key",
    fetcher,
  );
  assert.equal(await store.authenticate(token), id);
  assert.equal(await store.findParcel(token, id), null);
  const unauthenticated = createParcelStore(
    "https://example.test",
    "public-fixture-key",
    async () => new Response(null, { status: 401 }),
  );
  assert.equal(await unauthenticated.authenticate(token), null);
});

Deno.test("provider receives the frontend score and only selected synthetic data", async () => {
  const { parcelId, ...expected } = rankParcels([parcel], criteria)[0].result;
  assert.equal(parcelId, id);
  const handler = createHandler({
    authenticate: async () => id,
    findParcel: async (receivedToken, receivedId) => {
      assert.equal(receivedToken, token);
      assert.equal(receivedId, id);
      return parcel;
    },
    explain: async (context) => {
      const data = JSON.parse(context);
      assert.deepEqual(data.scoring, expected);
      assert.equal(data.parcel.has_water, null);
      for (
        const value of [id, token, parcel.name, parcel.source, parcel.location]
      ) {
        assert.ok(!context.includes(value));
      }
      return explainWithGemini(context, "mock-api-key", async (url, init) => {
        assert.match(String(url), /gemini-3\.1-flash-lite:generateContent$/);
        assert.equal(
          new Headers(init?.headers).get("x-goog-api-key"),
          "mock-api-key",
        );
        const body = JSON.parse(String(init?.body));
        assert.equal(
          body.generationConfig.responseMimeType,
          "application/json",
        );
        assert.deepEqual(
          body.generationConfig.responseJsonSchema.required,
          Object.keys(explanation),
        );
        return providerOutput(explanation);
      });
    },
  });

  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ...explanation,
    disclaimer: DISCLAIMER,
  });
});

function providerOutput(value: unknown, finishReason = "STOP") {
  return Response.json({
    candidates: [{
      finishReason,
      content: { parts: [{ text: JSON.stringify(value) }] },
    }],
  });
}

Deno.test("rejects incomplete, oversized, truncated and disclaimer-bearing model output", async () => {
  for (
    const reply of [
      providerOutput({ summary: "Only a summary" }),
      providerOutput({ ...explanation, strengths: [" "] }),
      providerOutput({ ...explanation, summary: "a".repeat(601) }),
      providerOutput({ ...explanation, disclaimer: "Model disclaimer" }),
      providerOutput(explanation, "MAX_TOKENS"),
      new Response("invalid JSON"),
      new Response("a".repeat(33 * 1024)),
    ]
  ) {
    await assert.rejects(explainWithGemini("{}", "mock", async () => reply), {
      code: "invalid_provider_response",
    });
  }
});

Deno.test("provider timeout, quota, HTTP errors and network errors are distinct", async () => {
  const timeout: typeof fetch = (_url, options) =>
    new Promise((_resolve, reject) => {
      options?.signal?.addEventListener(
        "abort",
        () => reject(options.signal?.reason),
        { once: true },
      );
    });
  await assert.rejects(
    explainWithGemini("{}", "mock", timeout, AbortSignal.timeout(5)),
    {
      code: "provider_timeout",
    },
  );
  for (const status of [429, 500, 403]) {
    await assert.rejects(
      explainWithGemini(
        "{}",
        "mock",
        async () => new Response("private detail", { status }),
      ),
      {
        code: status === 429 ? "rate_limited" : "provider_unavailable",
      },
    );
  }
  await assert.rejects(
    explainWithGemini("{}", "mock", async () => {
      throw new TypeError("network");
    }),
    {
      code: "provider_unavailable",
    },
  );
});

Deno.test("maps provider errors to safe responses and caps repeated calls per worker", async () => {
  let calls = 0;
  const codes = [
    "rate_limited",
    "provider_timeout",
    "invalid_provider_response",
    "provider_unavailable",
  ] as const;
  const handler = createHandler({
    authenticate: async () => id,
    findParcel: async () => parcel,
    explain: async () => {
      const code = codes[calls++];
      if (code) throw new GeminiError(code);
      return explanation;
    },
  });
  for (const [index, status] of [429, 504, 502, 503].entries()) {
    const response = await handler(request());
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.code, codes[index]);
    assert.equal(typeof body.message, "string");
  }
  assert.equal((await handler(request())).status, 200);
  const limited = await handler(request());
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("Retry-After")) > 0);
  assert.equal(calls, 5);
});

Deno.test("provider context explicitly allowlists fields even when runtime data has additions", () => {
  const additionalParcelData = {
    ...parcel,
    ownerEmail: "private@example.test",
    coordinates: [12, 34],
    credentials: { accessToken: token },
  };
  const result = evaluateParcel(parcel, criteria);
  const additionalScoreData = {
    ...result,
    auditNote: "private audit note",
    factors: result.factors.map((factor) => ({
      ...factor,
      privateNote: token,
    })),
  };
  const data = JSON.parse(
    buildContext(additionalParcelData, { ...criteria }, additionalScoreData),
  );
  const {
    id: _id,
    name: _name,
    location: _location,
    source: _source,
    ...expectedParcel
  } = parcel;
  const { parcelId: _parcelId, ...expectedScore } = result;
  assert.deepEqual(data, {
    parcel: expectedParcel,
    criteria: {
      investmentType: "Residential",
      minAreaM2: 500,
      maxBudgetEur: 60_000,
    },
    scoring: expectedScore,
  });
});

Deno.test("ineligible parcel context omits only the overall score and parcel ID", async () => {
  const ineligible = { ...parcel, zoning: "industriale" } satisfies Parcel;
  const result = evaluateParcel(ineligible, criteria);
  assert.equal(result.status, "ineligible");
  const { score, parcelId: _parcelId, ...expected } = result;
  assert.equal(typeof score, "number");
  assert.ok(expected.blockingReasons.length);
  assert.ok(expected.warnings.length);

  const handler = createHandler({
    authenticate: async () => id,
    findParcel: async () => ineligible,
    explain: async (context) => {
      assert.deepEqual(JSON.parse(context).scoring, expected);
      return explanation;
    },
  });
  assert.equal((await handler(request())).status, 200);
});

const configuredEnv: Record<string, string> = {
  SUPABASE_URL: "https://example.test",
  SUPABASE_ANON_KEY: "sb_publishable_fixture",
  GEMINI_API_KEY: "fixture-key",
};

const unavailable = {
  code: "analysis_unavailable",
  message: "AI analysis is temporarily unavailable. Please try again.",
};

Deno.test("dotted Gemini keys pass configuration and reach the mocked provider", async () => {
  for (const geminiKey of ["fixture.key", "fixture-key.part_2.v3"]) {
    const events: Diagnostic[] = [];
    let providerCalls = 0;
    const handler = createConfiguredHandler(
      (name) => name === "GEMINI_API_KEY" ? geminiKey : configuredEnv[name],
      async (url, init) => {
        const address = new URL(String(url));
        if (address.pathname === "/auth/v1/user") {
          return Response.json({ id, role: "authenticated" });
        }
        if (address.pathname === "/rest/v1/parcels") {
          return Response.json([parcel]);
        }
        assert.equal(address.hostname, "generativelanguage.googleapis.com");
        assert.equal(
          new Headers(init?.headers).get("x-goog-api-key"),
          geminiKey,
        );
        providerCalls++;
        return providerOutput(explanation);
      },
      (event) => events.push(event),
    );

    const response = await handler(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ...explanation,
      disclaimer: DISCLAIMER,
    });
    assert.equal(providerCalls, 1);
    assert.deepEqual(events, [{
      event: "parcel_analysis_auth_http",
      status: 200,
    }]);
  }
});

Deno.test("missing or invalid configuration returns a generic 503 without outbound requests", async () => {
  const serviceRoleKey = "header." +
    btoa(JSON.stringify({ role: "service_role" })) + ".signature";
  for (
    const [name, value] of [
      ["SUPABASE_URL", undefined],
      ["SUPABASE_ANON_KEY", undefined],
      ["GEMINI_API_KEY", undefined],
      ["SUPABASE_URL", "http://example.test"],
      ["SUPABASE_URL", "https://user:password@example.test"],
      ["SUPABASE_URL", "https://example.test?"],
      ["SUPABASE_URL", "https:example.test"],
      ["SUPABASE_ANON_KEY", serviceRoleKey],
      ["SUPABASE_ANON_KEY", "sb_secret_fixture"],
      ["GEMINI_API_KEY", " "],
      ["GEMINI_API_KEY", "key with spaces"],
      ["GEMINI_API_KEY", "fixture. key"],
      ["GEMINI_API_KEY", "fixture.key\n"],
      ["GEMINI_API_KEY", "fixture.\u0000key"],
    ] as const
  ) {
    let calls = 0;
    const handler = createConfiguredHandler(
      (key) => key === name ? value : configuredEnv[key],
      () => {
        calls++;
        return neverCalled();
      },
    );
    const response = await handler(request());
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
    assert.deepEqual(await response.json(), unavailable);
    assert.equal(calls, 0);
  }
});

Deno.test("Supabase auth and parcel lookup outages return a generic 503 before Gemini", async () => {
  for (const failurePath of ["/auth/v1/user", "/rest/v1/parcels"]) {
    for (const failure of ["http", "network", "malformed"]) {
      const paths: string[] = [];
      const handler = createConfiguredHandler(
        (key) => configuredEnv[key],
        async (url) => {
          const path = new URL(String(url)).pathname;
          paths.push(path);
          if (path === failurePath) {
            if (failure === "network") {
              throw new TypeError("Private network detail");
            }
            return new Response("Private upstream detail", {
              status: failure === "http" ? 502 : 200,
            });
          }
          assert.equal(path, "/auth/v1/user");
          return Response.json({ id, role: "authenticated" });
        },
      );
      const response = await handler(request());
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), unavailable);
      assert.deepEqual(
        paths,
        failurePath === "/auth/v1/user"
          ? [failurePath]
          : ["/auth/v1/user", failurePath],
      );
    }
  }
});

Deno.test("worker enforces 30 total provider attempts across distinct users", async () => {
  let calls = 0;
  const handler = createHandler({
    authenticate: async (authenticatedToken) => authenticatedToken,
    findParcel: async () => parcel,
    explain: async () => {
      calls++;
      if (calls % 2 === 0) throw new GeminiError("provider_unavailable");
      return explanation;
    },
  });

  for (let index = 0; index < 30; index++) {
    const response = await handler(
      request(input, {
        Authorization: "Bearer header.user" + index + ".signature",
      }),
    );
    assert.equal(response.status, index % 2 === 0 ? 200 : 503);
  }
  const rejected = await handler(
    request(input, { Authorization: "Bearer header.newUser.signature" }),
  );
  assert.equal(rejected.status, 429);
  assert.equal((await rejected.json()).code, "rate_limited");
  assert.ok(Number(rejected.headers.get("Retry-After")) > 0);
  assert.equal(calls, 30);
});

Deno.test("configuration diagnostics distinguish missing and invalid settings without exposing values", async () => {
  const events: Diagnostic[] = [];
  const values: Record<string, string> = {
    SUPABASE_URL: "https://private-user:private-password@example.test",
    GEMINI_API_KEY: "",
  };
  const handler = createConfiguredHandler(
    (name) => values[name],
    neverCalled,
    (event) => events.push(event),
  );

  assert.equal(
    (await handler(request(input, { Authorization: "" }))).status,
    401,
  );
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), unavailable);
  assert.deepEqual(events, [
    { event: "parcel_analysis_env_invalid", variable: "SUPABASE_URL" },
    { event: "parcel_analysis_env_missing", variable: "SUPABASE_ANON_KEY" },
    { event: "parcel_analysis_env_missing", variable: "GEMINI_API_KEY" },
  ]);
});

Deno.test("Auth HTTP status diagnoses placeholder bearer rejection and upstream failures", async () => {
  for (
    const [upstream, expected] of [[401, 401], [403, 401], [500, 503], [
      502,
      503,
    ]]
  ) {
    const events: Diagnostic[] = [];
    const paths: string[] = [];
    const handler = createConfiguredHandler(
      (name) => configuredEnv[name],
      async (url) => {
        paths.push(new URL(String(url)).pathname);
        return new Response("private upstream body", { status: upstream });
      },
      (event) => events.push(event),
    );
    const response = await handler(request());
    assert.equal(response.status, expected);
    assert.deepEqual(
      await response.json(),
      expected === 503 ? unavailable : {
        code: "unauthorized",
        message: "Sign in to request AI analysis.",
      },
    );
    assert.deepEqual(paths, ["/auth/v1/user"]);
    assert.deepEqual(events, [{
      event: "parcel_analysis_auth_http",
      status: upstream,
    }]);
  }
});

Deno.test("Auth transport diagnostics distinguish network rejection and timeout", async () => {
  for (const reason of ["network_failure", "timeout"] as const) {
    const events: Diagnostic[] = [];
    const handler = createConfiguredHandler(
      (name) => configuredEnv[name],
      async (_url, init) => {
        if (reason === "network_failure") {
          throw new TypeError("private network error");
        }
        const signal = init?.signal;
        assert.ok(signal);
        return await new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        });
      },
      (event) => events.push(event),
    );
    const response = await handler(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), unavailable);
    assert.deepEqual(events, [{
      event: "parcel_analysis_auth_transport",
      reason,
    }]);
  }
});

Deno.test("unexpected errors log only the fixed stage", async () => {
  const events: Diagnostic[] = [];
  const log = (event: Diagnostic) => events.push(event);
  const configFailure = createConfiguredHandler(
    () => {
      throw new Error("private configuration value");
    },
    neverCalled,
    log,
  );
  assert.deepEqual(await (await configFailure(request())).json(), unavailable);

  const authFailure = createConfiguredHandler(
    (name) => configuredEnv[name],
    async () => new Response("private malformed Auth body"),
    log,
  );
  assert.deepEqual(await (await authFailure(request())).json(), unavailable);

  const lookupFailure = createHandler({
    authenticate: async () => id,
    findParcel: async () => {
      throw new Error("private parcel data");
    },
    explain: neverCalled,
  }, log);
  assert.deepEqual(await (await lookupFailure(request())).json(), unavailable);
  assert.deepEqual(events, [
    { event: "parcel_analysis_internal_error", stage: "configuration" },
    { event: "parcel_analysis_auth_http", status: 200 },
    { event: "parcel_analysis_internal_error", stage: "auth" },
    { event: "parcel_analysis_internal_error", stage: "parcel_lookup" },
  ]);
});
