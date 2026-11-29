type EnvironmentName = "SUPABASE_URL" | "SUPABASE_ANON_KEY" | "GEMINI_API_KEY";

export type Diagnostic =
  | {
    event: "parcel_analysis_env_missing" | "parcel_analysis_env_invalid";
    variable: EnvironmentName;
  }
  | { event: "parcel_analysis_auth_http"; status: number }
  | {
    event: "parcel_analysis_auth_transport";
    reason: "timeout" | "network_failure";
  }
  | {
    event: "parcel_analysis_internal_error";
    stage: "configuration" | "auth" | "parcel_lookup" | "analysis";
  };

export type DiagnosticLogger = (entry: Diagnostic) => void;

export const logDiagnostic: DiagnosticLogger = (entry) =>
  console.log(JSON.stringify(entry));
