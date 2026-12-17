# Land Intelligence Kosovo

Land Intelligence Kosovo is a university semester project built with Expo, React Native, TypeScript, and Supabase. The mobile prototype helps users search a synthetic Kosovo parcel dataset and keep a history of their investment requests.

## Current functionality

- **Authentication.** Supabase Auth supports email and password registration, sign-in, sign-out, and session persistence. These flows were verified on a physical Android device.
- **Parcel search.** Signed-in users select Residential, Commercial, or Industrial and enter a municipality, minimum area, and maximum budget. The app filters demo parcels by municipality, area, and budget. Investment type determines how matching parcels are scored and classified for eligibility.
- **Investment requests.** Users can save the submitted criteria, including `min_area_m2`, and view their own history. PostgreSQL row-level security (RLS) enforces ownership, and isolation was functionally verified with two accounts.
- **Parcel analysis and comparison.** Users can expand deterministic analysis and compare two eligible or needs-verification parcels. The expanded analysis also offers on-demand AI explanations.

## Prototype limitations

- Parcel data and scoring attributes are synthetic. Suitability scores and eligibility decisions come from a heuristic model.
- AI output is informational and does not constitute professional property advice. Structural validation cannot establish the factual accuracy of every AI statement.
- Rate limiting is local to each Edge Function worker. Client cancellation may leave server-side processing running.
- Successful explanations are cached in memory only and are lost when the authenticated view unmounts.

## M3 AI parcel analysis

**Implementation and verification date:** 02.12.2026

- The app freezes submitted search criteria before saving or querying. Results, labels, search retries, and AI requests use that same snapshot. Draft edits leave the active result set intact.
- **Generate AI Analysis** calls the authenticated Supabase Edge Function `parcel-analysis` with only `parcelId` and the submitted `criteria` in the JSON body. The session token is sent in the authorization header. The function authenticates the caller, retrieves the synthetic parcel under RLS, and recalculates its suitability with the shared deterministic scoring model. Gemini explains the result. The deterministic model controls scores and eligibility decisions.
- The function calls `gemini-3.1-flash-lite` server-side and reads `GEMINI_API_KEY` from Supabase Edge Function secrets. The model context includes the search budget and minimum area and excludes user identifiers, authentication tokens, and email addresses.
- The function validates the request and structured Gemini JSON at runtime, then adds a server-supplied disclaimer. The app validates the returned summary, strengths, concerns, verification steps, and disclaimer before displaying or caching them.
- AI generation starts only on user action. The app shows loading, success, and safe error feedback, with manual retry for recoverable failures. Request identity checks block duplicate taps and discard stale responses. Collapsing analysis, switching parcels, starting a valid search, or leaving the authenticated view cancels pending client requests.
- The in-memory cache stores validated successes by authenticated context, submitted search ID, and parcel ID. Reopening or switching back to a cached parcel shows its explanation immediately. Draft edits and token refresh preserve the cache. A new valid search, logout, account change, or unmount clears it.
- The form validates location and accepts positive safe integers for area and budget. Save success appears in green, and validation and failure messages appear in red. Request, search, history, and logout errors use safe operation-specific messages and distinguish recognized network failures.

See the [Edge Function](supabase/functions/parcel-analysis/handler.ts), [model context](supabase/functions/parcel-analysis/prompt.ts), and [frontend AI client](src/lib/ai/parcelAnalysis.ts).

### M3 verification

| Check | Confirmed result |
| --- | --- |
| Backend automated tests | 19/19 passed |
| Live backend regression after prompt refinement | 4/4 passed |
| Android search regression | 12/12 passed |
| Android AI testing | 13/14 passed. Rate limiting was not independently confirmed on Android. |
| Final Android regression after UX and cache improvements | 12/12 passed |
| TypeScript checking and `git diff --check` | Passed |
| Supabase dashboard verification on 2 December 2026 (since the latest deployment) | 11 invocations and zero errors reported |

The dashboard counts reflect a limited observation sample and do not establish overall production reliability.

### Academic AI-use disclosure

The team used Codex and Claude as coding assistants for implementation, verification support, and technical documentation. Claude assisted with the scoring model (`KRITERET.md`), the scoring logic and its tests, the analysis and comparison views, usage measurement, and the schema clean-up; the team reviewed and tested all changes. The project also uses Gemini at runtime to explain deterministic parcel assessments. See the [project progress log](PROGRES.md#2-kontributi-i-ai-agent) for the academic disclosure and earlier milestones.

## Scoring model, tests and usage measurement

**Updated:** 17.12.2026

- **Scoring model.** [`KRITERET.md`](KRITERET.md) documents the filters, eligibility status, eight weighted factors, data coverage and worked examples. [`src/lib/scoring/`](src/lib/scoring) implements it as pure TypeScript functions shared by the app and the `parcel-analysis` Edge Function.
- **Automated tests.** 37 Jest tests (`jest-expo`) cover the factor formulas, the four worked examples of `KRITERET.md`, eligibility rules, ranking and parcel comparison. Run them with `npm test`.
- **Usage measurement.** The [usage events migration](supabase/migrations/20261217120000_create_usage_events.sql) creates `public.usage_events`. The app records `search`, `analysis_view`, `ai_explanation` and `comparison` through [`src/lib/usage.ts`](src/lib/usage.ts). RLS allows a signed-in user only to insert their own events; nobody can read, update or delete them through the API. Only the event type, investment type, municipality and parcel ID are stored. [`supabase/usage_metrics.sql`](supabase/usage_metrics.sql) holds read-only statistics queries (active users, daily activity, funnel, returning users) for the SQL Editor.
- **Schema clean-up.** The [clean-up migration](supabase/migrations/20261217150000_remove_legacy_scoring_fields.sql) dropped the legacy `parcels.suitability_score` column and removed `Business` from the investment types allowed for new requests. Existing requests with legacy values are preserved.

| Verification (17.12.2026) | Result |
| --- | --- |
| Jest tests | 37/37 passed |
| Usage events security tests (local PostgreSQL replica) | 12/12 passed |
| Clean-up migration tests (local replica) and `ROLLBACK` trial in Supabase | Passed; `parcels` has 25 columns |
| Usage events recorded from a physical device | All four event types recorded |

### Parcel map

- **Show map** displays the search results with [`react-native-maps`](src/components/ParcelMap.tsx): green = eligible, orange = needs verification, red = not a match. Tapping a pin's label opens that parcel's analysis.
- The [coordinates migration](supabase/migrations/20261217180000_add_parcel_coordinates.sql) adds `latitude` and `longitude` to `parcels`. The demo coordinates are synthetic: each parcel sits at its `distance_center_km` from its municipality centre. A parcel without distance data has no coordinates and is not placed on the map.
- **APK note:** Expo Go needs no map configuration. An Android APK needs a Google Maps API key (Google Cloud project with Maps SDK for Android), restricted to the app's package name and SHA-1 certificate. iOS uses Apple Maps without a key.

## Run on Android with Expo Go

1. Install Node.js and a version of Expo Go compatible with the project's Expo SDK on your Android phone.
2. From the project folder, install dependencies.

   ```sh
   npm ci
   ```

3. Create a local `.env.local` with `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for a configured Supabase project. Use the project's client publishable key. Expo includes `EXPO_PUBLIC_` values in the app, so keep privileged credentials out of those variables.
4. Start Expo using a tunnel.

   ```sh
   npm run start:tunnel
   ```

5. Scan the terminal QR code with Expo Go and keep the development server running while you use the app.

## Run tests

```sh
npm test
```

## Check TypeScript

```sh
npm run typecheck
```

## Database security hardening (J6)

The team successfully tested the privilege migration in a transaction that ended with `ROLLBACK`, then applied it permanently to the hosted Supabase database running PostgreSQL **17.11**. Effective table privileges across `anon` and `authenticated` fell from **32 to 5**. All **32 of 32** effective table privilege checks matched the expected configuration, and all four existing RLS policies stayed intact.

| Table | `anon` | `authenticated` |
| --- | --- | --- |
| `investment_requests` | None | `SELECT`, `INSERT`, `UPDATE` |
| `parcels` | `SELECT` | `SELECT` |

The request policies restrict reads and updates to requests owned by the authenticated user and require new requests to be owned by the caller. The parcel policy allows both roles to read rows where `is_demo = true`.

See the [request ownership and RLS SQL](supabase/j6-hyrja-rls.sql), [privilege migration](supabase/migrations/20261128000000_restrict_land_table_privileges.sql), and [read-only verification SQL](supabase/verify_land_table_privileges.sql).

### SQL authorization tests

All **9 of 9** checks passed.

| Check | Result |
| --- | --- |
| Anonymous access to investment requests | Denied |
| Anonymous access to demo parcels | Allowed, with 5 visible demo parcels |
| Anonymous parcel update | Denied |
| Authenticated parcel update | Denied |
| User A request isolation | 5 own requests and 0 unauthorized requests |
| User B request isolation | 1 own request and 0 unauthorized requests |
| Update another user's request | 0 rows affected |
| Unauthorized ownership transfer | Rejected by RLS |
| Insert a request on behalf of another user | Rejected by RLS |

### Android regression tests

All **10 of 10** checks passed on a physical Android device. They covered authentication, parcel search, request creation, request history, sign-out, cross-user isolation, and session persistence.

### Verification scope

- Six existing investment requests have a `NULL` value for `pronari_id`. Their origin remains unverified. Preserve these rows as they are.
- SQL authorization tests used simulated database roles and JWT claims. HTTP request testing was outside their scope.
- Visibility of non-demo parcels has yet to be tested independently with a known non-demo record.
- The J6 review covered the targeted grant changes and the authorization and regression checks above. A comprehensive security audit was outside its scope.

## Parcel scoring schema and synthetic dataset

The [schema migration](supabase/migrations/20261128150000_add_parcel_scoring_attributes.sql) added 18 scoring-related attributes to `public.parcels` and validation constraints for the new fields. It made the legacy `suitability_score` nullable and added nullable `min_area_m2` to `public.investment_requests`. The investment type constraint accepts `Industrial` and temporarily retains `Business` for backward compatibility. Both temporary items were removed on 17.12.2026 (see *Scoring model, tests and usage measurement*).

The [dataset migration](supabase/migrations/20261128150100_seed_demo_parcels_for_scoring.sql) enriched the 5 existing synthetic parcels and inserted 16 more.

| Verification | Result |
| --- | --- |
| Transactional migration and rollback | PASS |
| Constraint tests | 16/16 passed |
| Permanent application through Supabase SQL Editor | PASS |
| Parcel count and distribution | 21 synthetic parcels. Mitrovica 8, Prishtina 7, Peja 6. |
| Column counts | 26 in `parcels` and 7 in `investment_requests` |
| Legacy scores | 16 parcels with `NULL` `suitability_score` |
| Existing investment requests | All 16 preserved by count and category |
| Effective table privilege checks | 32/32 passed, with 5 allowed and 27 denied |
| Explicit column ACLs | 0 |
| Row-level security | Enabled on both tables, with all four existing policies preserved |
| Physical Android regression via Expo Go | 10/10 passed, confirmed by the developer |

The team applied the migrations manually through Supabase SQL Editor. The recorded results cover that application method and do not establish Supabase CLI migration history. The verification covered the migration and regression checks above. A comprehensive security audit was outside its scope.

## Development roadmap

Completed: search and validation (M3), authenticated AI parcel analysis (M3), deterministic scoring with tests, analysis and comparison views, usage measurement, schema clean-up.

1. Navigation and a Parcel Details screen.
2. A device capability that serves the product (location: parcels near me), with graceful handling of denied permission.
3. Real-use evidence: usage statistics, user conversations and a letter of interest.
4. Android APK, privacy text and product page.
5. Independent Android verification of AI rate limiting.
6. Later: documented, verifiable parcel data with visible source and verification status.
