import { type DiagnosticLogger, logDiagnostic } from "./diagnostics.ts";
import { explainWithGemini } from "./gemini.ts";
import { createHandler } from "./handler.ts";
import { createParcelStore } from "./supabase.ts";
import { record } from "./validation.ts";

function validSupabaseUrl(value: string): boolean {
  const url = URL.parse(value);
  if (
    !url || !/^https?:\/\//i.test(value) || /[\s\p{Cc}]/u.test(value) ||
    url.username || url.password ||
    url.pathname !== "/" || url.href !== url.origin + "/"
  ) return false;

  return url.protocol === "https:" || (url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]", "kong"].includes(url.hostname));
}

function validAnonKey(value: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true;
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(value)) return false;

  // Check the legacy key's role to catch accidental service-role configuration.
  // Supabase verifies the signature when the key is used.
  try {
    const payload = value.split(".")[1].replaceAll("-", "+").replaceAll(
      "_",
      "/",
    );
    const claims: unknown = JSON.parse(atob(payload));
    return record(claims) && claims.role === "anon";
  } catch {
    return false;
  }
}

export function createConfiguredHandler(
  getEnv: (name: string) => string | undefined,
  fetcher = fetch,
  log: DiagnosticLogger = logDiagnostic,
) {
  try {
    const url = getEnv("SUPABASE_URL") ?? "";
    const anonKey = getEnv("SUPABASE_ANON_KEY") ?? "";
    const geminiKey = getEnv("GEMINI_API_KEY") ?? "";
    let valid = true;
    for (
      const [variable, value, validFormat] of [
        ["SUPABASE_URL", url, validSupabaseUrl(url)],
        ["SUPABASE_ANON_KEY", anonKey, validAnonKey(anonKey)],
        ["GEMINI_API_KEY", geminiKey, /^[A-Za-z0-9_.-]+$/.test(geminiKey)],
      ] as const
    ) {
      if (validFormat) continue;
      valid = false;
      log({
        event: value === ""
          ? "parcel_analysis_env_missing"
          : "parcel_analysis_env_invalid",
        variable,
      });
    }
    if (!valid) return createHandler(null, log);

    return createHandler({
      ...createParcelStore(url, anonKey, fetcher, log),
      explain: (context) => explainWithGemini(context, geminiKey, fetcher),
    }, log);
  } catch {
    log({ event: "parcel_analysis_internal_error", stage: "configuration" });
    return createHandler(null, log);
  }
}
let handler: ReturnType<typeof createConfiguredHandler> | undefined;

export default {
  fetch(request: Request) {
    handler ??= createConfiguredHandler((name) => Deno.env.get(name));
    return handler(request);
  },
};
