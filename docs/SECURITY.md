# Security

This document maps ParkSmart Nagpur's controls to the **OWASP Top 10:2025** categories, describes the authorisation
model and threat model, and lists known limitations. It describes controls that are implemented and, where stated,
tested. **It is not an OWASP certification** and no third-party penetration test has been performed.

## Architecture and trust boundaries

```
Browser (React SPA, anon key only) ──HTTPS──> Supabase
                                               ├─ Auth (GoTrue: sessions, email confirmation, rate limits)
                                               ├─ PostgREST  ──> Postgres with RLS + column grants
                                               │                └─ SECURITY DEFINER RPCs (all writes with rules)
                                               ├─ Storage (private bucket, storage.objects policies)
                                               └─ Realtime (public zone changes, own notifications)
```

- The browser is **untrusted**. Every UI check (route guards, hidden buttons, Zod validation) is a convenience; the
  database re-checks everything.
- There is no custom backend and no service-role key anywhere in the app. The client refuses to start if a
  privileged key (`service_role` JWT or `sb_secret_…`) is configured.
- Privileged logic lives in `supabase/functions.sql`: `SECURITY DEFINER` functions with `set search_path = ''`,
  fully-qualified names, explicit role checks, input validation and audit logging. `EXECUTE` is revoked from
  `public` and granted per function to `anon` / `authenticated` only where intended.

## OWASP Top 10:2025 mapping

### A01 Broken Access Control

- **RLS enabled on all 12 application tables** (`rls.sql`); default privileges revoked; only the columns each role
  needs are granted (e.g. anon can read approved/active `parking_zones` public columns only - not `partner_id`,
  verification notes or QR data).
- Writes that carry business rules (reports, sessions, submissions, approvals, roles, claims, QR, complaints) are
  **only** possible through RPCs that check `auth.uid()`, the caller's role and `is_disabled`.
- **Roles are never trusted from the browser.** Sign-up metadata can only produce `driver` or `contributor`
  (`handle_new_user`). A trigger (`protect_profile_privileges`) blocks any change to `role` / `is_disabled` unless it
  comes from an admin RPC or an operator session (SQL editor).
- Lane partners can act only on lanes where `partner_id = auth.uid()` (`private.is_zone_partner`).
- Contributors can read/edit only their own submissions, and only in editable states.
- Admin safeguards: no self role/status change, last admin cannot be demoted, reasons required.
- Storage: photos live in a **private** bucket; uploads only into `<uid>/<uuid>.<ext>`; reading is limited to the
  owner, admins, or photos of published lanes (via signed URLs); deletion only for unpublished own photos.
- QR tokens are 256-bit random values; only a SHA-256 hash is stored, so lane IDs cannot be turned into valid codes.
- Open-redirect protection for `?next=` (`safeInternalPath`) and scanned QR codes (`parseScannedQr`).
- **Tested:** `tests/integration/database.security.test.js` runs the real SQL files in PGlite and checks RLS,
  role escalation attempts, partner isolation, storage policies, audit immutability and more (35 tests);
  `routes-and-i18n.test.jsx` checks UI guards.

### A02 Security Misconfiguration

- `vercel.json` sets CSP (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`,
  `form-action 'self'`, explicit `connect-src`/`img-src`), HSTS, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy`, a restrictive `Permissions-Policy` (camera/geolocation self only),
  COOP and CORP. `index.html` is `no-store`; hashed assets are immutable.
- No inline scripts in `index.html` (checked by an e2e test). Source maps are not emitted for production builds.
- Errors shown to users are short translated messages; raw database errors are never displayed
  (`utils/errorHandler.js`). Logging is development-only.
- Storage bucket is private with MIME allow-list (JPEG/PNG/WebP) and 5 MB limit at bucket level.
- `.env*` files are git-ignored and rejected by `npm run check:secrets`.
- **Your responsibility:** Supabase Auth URL configuration, email confirmation, and keeping the CSP in sync with
  any custom domains (see SETUP_GUIDE).

### A03 Software Supply Chain Failures

- Exact versions pinned (`save-exact`), `package-lock.json` committed, `npm ci` in CI/Vercel.
- `.npmrc` sets `ignore-scripts=true` (no install-time scripts) and `engine-strict=true`.
- Small dependency set from well-known projects; no CDN scripts at runtime (fonts and libraries are bundled).
- `npm audit` was run during the build of this release: **0 known vulnerabilities** at that time. Upgrades are not
  forced automatically; review `npm run outdated` and changelogs before upgrading.
- Recommendation: enable Dependabot/Renovate and `npm audit` in CI.

### A04 Cryptographic Failures

- All traffic over HTTPS (HSTS with preload). Supabase handles password hashing and JWT signing.
- QR tokens: `gen_random_bytes(32)` (pgcrypto), base64url; stored only as SHA-256 (`bytea(32)`); shown once.
- No secrets in the frontend bundle; only the public anon key.
- No sensitive data in URLs except opaque QR tokens on `/q/<token>`, which are removed from the address bar
  after resolution and kept only in `sessionStorage` for the check-in.

### A05 Injection

- No SQL string building in the app: supabase-js / PostgREST parameterise everything; RPCs use typed parameters.
  Dynamic SQL is not used in functions.
- Input validation on both sides: Zod schemas in the browser; length, range, enum, Nagpur-bounds and format checks
  plus `CHECK` constraints in Postgres.
- XSS: React escapes output; ESLint bans `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval` and
  `new Function`; `check:secrets` also fails the build on `dangerouslySetInnerHTML`. Leaflet markers use fixed
  SVG templates with no user text. Notifications are rendered from `kind + params` through i18n, never HTML.
  The `like` filter in audit-log search strips `%`, `_` and `\`.
- Strict CSP blocks injected scripts as a second layer.

### A06 Insecure Design

- Legal verification is separate from availability; only admin-approved lanes are ever shown as legal or
  recommended (`isRecommendable` + RLS).
- Reports expire after 30 minutes and are then shown as "Availability not confirmed."; the Trust Score is labelled
  as reliability, not a guarantee.
- Abuse limits enforced in the database (with advisory locks to prevent races):
  reports 1 per lane per 2 minutes and 30 per hour; check-ins 10 per hour and one open session per driver
  (unique partial index); submissions 5 per day; complaints 10 per day; 3 pending partner claims; anonymous search
  logging has a global flood valve. Duplicate lanes within 25 m are rejected.
- State machines for submissions, complaints and claims are enforced in RPCs (mirrored in `utils/transitions.js`).
- Privacy by design: no location history; search demand stored only as rounded grid cells without user IDs.

### A07 Authentication Failures

- Supabase Auth with email confirmation, PKCE flow, and server-side rate limits.
- Password policy: 8-72 characters with upper, lower and digit (client) - configure the same minimum in Supabase.
- Generic sign-in errors (no account enumeration); sign-up always shows a generic "check your email" message.
- Client-side back-off after 5 failed attempts (UX only; Supabase rate limits are authoritative).
- Sign out locally or from **all devices** (`signOut({ scope: 'global' })`); password reset via email link; session
  expiry handled with a re-login prompt. Disabled accounts are blocked in the UI and in every RPC.

### A08 Software or Data Integrity Failures

- Audit logs are append-only (trigger blocks UPDATE/DELETE, no grants for writes from clients).
- Verification fields on `parking_zones` can only change through admin RPCs (`protect_zone_verification` trigger).
- Uploaded files: type, extension and size checked, and **magic bytes** sniffed in the browser; bucket enforces MIME
  allow-list and size; storage paths are UUIDs (user-chosen file names are never used).
- Builds are reproducible from the lockfile; no runtime third-party scripts.

### A09 Security Logging and Alerting Failures

- Audited events: `auth.sign_in`, `user.role_changed`, `user.disabled/enabled`, `submission.*`, `zone.updated`,
  `zone.deactivated`, `zone.closed_temporarily/reopened`, `claim.*`, `partner.assigned/revoked`, `qr.generated/
  regenerated/revoked`, `complaint.*`, `account.deleted`, and **`permission.denied`** (rate-limited per user/RPC).
- Logs contain actor, role, action, entity and minimal metadata - never passwords, tokens, QR secrets or precise
  user locations.
- Admins can review logs in-app. **Alerting is not automated** in this release - see recommendations below.

### A10 Mishandling of Exceptional Conditions

- All async calls go through `callRpc` / `runQuery` with timeouts and normalisation to `AppError`; unknown errors
  become a generic message. Functions fail closed (unknown role, missing profile, invalid hours => no access /
  not legal).
- React `ErrorBoundary` around the app; per-page error states with retry; offline banner and last-loaded data.
- Upload rollback: if creating a submission fails after uploading photos, the uploaded files are removed.
- Forms prevent duplicate submission and keep user input on errors; server field errors are mapped to the field.

## Threat model (summary)

| Threat | Mitigation |
| --- | --- |
| User promotes themself to admin | Sign-up limited to driver/contributor; trigger blocks role changes outside admin RPCs; tested |
| Partner edits another shop's lane | `is_zone_partner` check in every partner RPC; tested |
| Fake "legal" lane | Only admins approve; approval requires explicit legality confirmation; audit log |
| Report spam to fake availability | Per-lane cooldown, hourly limit, 30-min expiry, agreement and partner signals in Trust Score |
| QR forgery / guessing | 256-bit random tokens, hash-only storage, revocation, server-side resolution |
| Malicious QR redirect | Scanner accepts only own-origin `/q/<token>` URLs or bare tokens |
| Stored XSS via lane names/notes | React escaping, no HTML rendering, CSP, lint ban |
| Malicious file upload | Private bucket, MIME + size limits, magic-byte check, UUID paths, per-user folder, quota |
| Data leakage of other users | RLS + column grants; anon cannot read profiles, sessions, reports' reporter IDs |
| Secret leakage | Anon key only; privileged-key detection; secret scan; `.env` ignored |

## Data protection and privacy

- Location is used in the browser to find nearby parking; it is not stored unless required for a feature the user
  chooses (submission coordinates; check-in records the lane, not the user's GPS position).
- Users can delete their account in-app (`delete_my_account`): profile, sessions, favourites, notifications and
  unpublished photos are removed; published lanes remain without the contributor's identity.
- Privacy notice at `/privacy` (all three languages).

## Known limitations and recommendations

1. **Server-side image content scanning** is not performed (the browser sniffs magic bytes; the bucket enforces MIME
   type from the upload header). For higher assurance, add an Edge Function to re-encode images and strip EXIF.
2. **EXIF metadata** (which may include GPS) is not stripped from uploaded photos. Photos are private until approval;
   consider re-encoding before publishing.
3. **Alerting**: configure alerts (e.g. Supabase log drains / a scheduled query) for spikes in `permission.denied`,
   failed sign-ins and role changes.
4. **CAPTCHA** is not enabled by default; enable Supabase CAPTCHA for sign-up if abuse appears.
5. Rate limits are per account; a determined attacker with many accounts can still submit noise - admins should
   monitor reports and disable abusive accounts.
6. `style-src 'unsafe-inline'` is required by Leaflet/Recharts inline styles.
7. Database tests run against PGlite with a minimal Supabase stub (roles, `auth.uid()`, storage schema). Re-run the
   key scenarios on a real Supabase staging project before launch (see QA_CHECKLIST).

## Reporting a vulnerability

Please report security issues privately to the project maintainers rather than opening a public issue. Include
steps to reproduce and the affected URL/version.
