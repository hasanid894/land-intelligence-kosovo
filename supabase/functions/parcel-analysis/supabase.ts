import { type DiagnosticLogger, logDiagnostic } from "./diagnostics.ts";
import type { Parcel } from "../../../src/lib/scoring/types.ts";
import { record, UUID } from "./validation.ts";

const COLUMNS = [
  "id",
  "name",
  "location",
  "area_m2",
  "price_eur",
  "is_demo",
  "zoning",
  "road_access",
  "road_ownership",
  "has_water",
  "has_electricity",
  "has_sewage",
  "building_coefficient",
  "distance_center_km",
  "distance_essential_services_km",
  "distance_public_transport_km",
  "slope_percentage",
  "noise_level",
  "ownership_status",
  "has_legal_encumbrance",
  "flood_risk",
  "environmental_risk",
  "source",
  "verification_status",
].join(",");

export class AuthUpstreamError extends Error {}

export function createParcelStore(
  baseUrl: string,
  publicKey: string,
  fetcher = fetch,
  log: DiagnosticLogger = logDiagnostic,
) {
  function get(
    path: string,
    token: string,
    signal = AbortSignal.timeout(5_000),
  ) {
    return fetcher(new URL(path, baseUrl), {
      headers: { apikey: publicKey, Authorization: `Bearer ${token}` },
      redirect: "error",
      signal,
    });
  }

  return {
    async authenticate(token: string): Promise<string | null> {
      const signal = AbortSignal.timeout(5_000);
      let response: Response;
      try {
        response = await get("/auth/v1/user", token, signal);
      } catch {
        log({
          event: "parcel_analysis_auth_transport",
          reason: signal.aborted ? "timeout" : "network_failure",
        });
        throw new AuthUpstreamError();
      }
      log({ event: "parcel_analysis_auth_http", status: response.status });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if ([400, 401, 403].includes(response.status)) return null;
        throw new AuthUpstreamError();
      }
      let user: unknown;
      try {
        user = await response.json();
      } catch (error) {
        if (!signal.aborted && !(error instanceof TypeError)) throw error;
        log({
          event: "parcel_analysis_auth_transport",
          reason: signal.aborted ? "timeout" : "network_failure",
        });
        throw new AuthUpstreamError();
      }
      if (
        !record(user) || typeof user.id !== "string" || !UUID.test(user.id) ||
        user.role !== "authenticated"
      ) return null;
      return user.id;
    },

    async findParcel(token: string, id: string): Promise<Parcel | null> {
      const params = new URLSearchParams({
        id: `eq.${id}`,
        is_demo: "eq.true",
        verification_status: "eq.sintetike",
        select: COLUMNS,
        limit: "1",
      });
      const response = await get(`/rest/v1/parcels?${params}`, token);
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if ([401, 403, 404].includes(response.status)) return null;
        throw new Error("Parcel lookup unavailable");
      }
      const rows: Parcel[] = await response.json();
      return rows[0] ?? null;
    },
  };
}
