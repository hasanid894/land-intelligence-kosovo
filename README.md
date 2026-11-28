# Land Intelligence Kosovo

Land Intelligence Kosovo is a university semester project built with Expo, React Native, TypeScript, and Supabase. The mobile prototype helps users search a synthetic Kosovo parcel dataset and keep a history of their investment requests.

## Current functionality

- **Authentication.** Supabase Auth supports email and password registration, sign-in, sign-out, and session persistence. These flows were verified on a physical Android device.
- **Parcel search.** Signed-in users enter an investment type, municipality, minimum area, and maximum budget. The app queries Supabase for demo parcels matching the municipality, minimum area, and budget. Investment type is saved with the request and currently has no effect on filtering.
- **Investment requests.** Users can save requests and view their own history. PostgreSQL row-level security (RLS) enforces ownership, and isolation was functionally verified with two accounts.

## Prototype limitations

- The minimum area (`minimum_area`) is used for search and is not persisted in `investment_requests`.
- Parcel records are synthetic examples stored in Supabase.
- The stored `suitability_score` is illustrative. It does not represent a calculated or verified investment assessment.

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

## Development roadmap

1. Improve search logic, input validation, and error handling.
2. Refine the data model where needed to support the next features.
3. Implement a Parcel Details screen.
4. Implement AI Parcel Assessment through a Supabase Edge Function. Return validated, structured JSON and keep provider API keys in server-side secrets. Ground assessments in available parcel data and distinguish missing or unverified information.
5. Test AI functionality and failure handling, including invalid responses and provider outages.
6. Integrate documented, verifiable parcel data and make its source and verification status visible.
