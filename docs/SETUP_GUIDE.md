# Setup guide

## 1. Requirements

- Node.js 20 or newer (tested with Node 22) and npm 10
- A Supabase project (free tier is enough)
- Optional: a Vercel account for hosting

## 2. Install

```bash
npm ci            # uses the committed package-lock.json; install scripts are disabled by .npmrc
npm run dev       # preview mode with DEMO DATA until Supabase is configured
```

## 3. Create the database

In **Supabase -> SQL Editor**, run these files **in this order** (each is idempotent where possible):

| # | File | Purpose |
| - | --- | --- |
| 1 | `supabase/schema.sql` | Types, tables, constraints, indexes, triggers |
| 2 | `supabase/functions.sql` | Helper functions (private schema) and all RPCs |
| 3 | `supabase/rls.sql` | Row Level Security, column grants, Realtime publication |
| 4 | `supabase/storage.sql` | Private `submission-photos` bucket and its policies |
| 5 | `supabase/seed.sql` | **DEMO DATA**: 9 approved lanes, 2 pending + 1 rejected submission, ~30 reports, complaints, search events |

To refresh demo availability later (reports expire after 30 minutes):

```sql
select private.refresh_demo_reports();
```

To remove all demo data before a real launch: `delete from public.parking_zones where is_demo;` and the same for
`zone_submissions`, `complaints`, `search_events` (`is_demo` / demo flags), or simply do not run `seed.sql`.

## 4. Configure Supabase Auth

**Authentication -> URL Configuration**

- Site URL: `https://your-domain` (or `http://localhost:5173` for development)
- Redirect URLs: `https://your-domain/auth/callback`, `https://your-domain/reset-password`
  (plus the `http://localhost:5173/...` equivalents for development)

**Authentication -> Providers -> Email**

- Enable **Confirm email**.
- Minimum password length **8** (the app also requires upper/lowercase and a digit).
- If available on your plan, enable **leaked password protection**.

**Authentication -> Rate limits**: keep the defaults or tighten them; the app additionally backs off after 5
failed sign-ins per browser session.

Optional: enable CAPTCHA (hCaptcha/Turnstile) for sign-up in Supabase; the UI does not need changes for
server-side enforcement on supported flows, but you may want to add the widget.

## 5. Environment variables

```bash
cp .env.example .env.local
```

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The **anon / publishable** key from Project Settings -> API |
| `VITE_PUBLIC_SITE_URL` | Optional. Public origin used inside QR stickers (defaults to the current origin) |

Never put the `service_role` / secret key in any `VITE_` variable: those values are bundled into the browser. The
app refuses to start its Supabase client if it detects a privileged key.

`.env`, `.env.local` and other env files are excluded by `.gitignore` and by the secret scan.

## 6. Create the first admin

1. Start the app, open **Register**, create your own account and confirm the email.
2. Edit `supabase/bootstrap_admin.sql`, replace `REPLACE_WITH_ADMIN_EMAIL` with your email, run it in the SQL editor.
   It refuses to run if an admin already exists or the email is unconfirmed, and writes an audit log entry.
3. Further admins / partners are promoted in-app (**Admin -> Users**), always with a reason and an audit entry.

## 7. Demo accounts (optional, DEMO DATA)

No passwords are stored in this repository. To get one account per role:

1. Register these users in the app (or **Authentication -> Users -> Add user** with *Auto confirm*), choosing your
   own strong passwords:
   - `driver.demo@parksmart.test` (Driver)
   - `contributor.demo@parksmart.test` (Contributor)
   - `partner.demo@parksmart.test` (register as Driver; promoted by the script)
   - `admin.demo@parksmart.test` (register as Driver; promoted by the script)
2. Run `supabase/demo_accounts.sql`. It assigns roles, gives the partner two demo lanes, creates claims, sessions
   and favourites. **Never run it in production.**

## 8. Deploy to Vercel

1. Import the repository in Vercel (framework: Vite; build `npm run build`; output `dist`).
2. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (and optionally `VITE_PUBLIC_SITE_URL`) for Production and
   Preview.
3. Deploy. `vercel.json` adds the SPA rewrite and security headers (CSP, HSTS, X-Frame-Options, nosniff,
   Referrer-Policy, Permissions-Policy, COOP/CORP).
4. Add the Vercel domain to the Supabase Auth Site URL / Redirect URLs.

If you use a **custom Supabase domain** or another tile server, update `connect-src` / `img-src` in the CSP inside
`vercel.json`.

## 9. Verify

```bash
npm run verify        # lint, i18n parity, unit/component/DB tests, build, secret scan
npm run audit         # dependency vulnerabilities (production deps)
npx playwright install chromium && npm run test:e2e   # or PW_CHANNEL=msedge npm run test:e2e
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Banner "Preview mode" | Env vars missing or not prefixed with `VITE_`; restart `npm run dev` |
| "A privileged Supabase key was detected" | You used the service_role key; use the anon key |
| Email links open the wrong site | Fix Site URL / Redirect URLs in Supabase Auth |
| Photos fail to upload | Run `storage.sql`; only JPG/PNG/WebP up to 5 MB, max 3 per submission |
| Live updates show "Updates paused" | Realtime publication missing: re-run the end of `rls.sql` |
