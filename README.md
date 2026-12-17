# ParkSmart Nagpur

Makes hidden side-lane parking in Nagpur **visible, trusted and legal**. Drivers find verified parking lanes in
Sitabuldi, Dharampeth and Sadar, see whether parking is legal *right now* (Asia/Kolkata time), check a Trust Score,
report availability, check in by QR sticker, and get directions. Contributors suggest new lanes, shopkeepers (Lane
Partners) confirm availability, and admins verify everything.

> **Critical rule:** a location is shown as legal parking **only after an admin has verified it**. Legal
> verification is separate from availability. Availability reports expire after 30 minutes
> ("Availability not confirmed."). The Trust Score is *reliability of information, not a guarantee of space.*

All seed records are **DEMO DATA** and are labelled as such in the UI. Nothing in this repository claims a real,
official verification of any lane.

## Stack

React 19 + Vite + JavaScript · React Router · Tailwind CSS with shadcn-style components · Lucide icons ·
Supabase (Postgres, Auth, Storage, Realtime, RPC) · Leaflet / React Leaflet / OpenStreetMap / leaflet.heat ·
Recharts · React Hook Form + Zod · qrcode + html5-qrcode · react-i18next (English, हिन्दी, मराठी) ·
Vitest + Testing Library + PGlite (real Postgres SQL tests) + Playwright · Vercel. There is **no custom server**:
all privileged logic lives in Postgres (RLS + `SECURITY DEFINER` RPCs).

## Roles

| Role | Can |
| --- | --- |
| Guest | Browse map/list, filters, Best Near Me, lane details, legal status, Trust Score, directions, scan QR to view a lane, change language |
| Driver | + report availability, check in / out (manual or QR), parking history, favourites, complaints, notifications, profile, delete account |
| Contributor | + suggest lanes with photos & GPS, edit while pending / when info is requested, withdraw, track status |
| Lane Partner | + confirm availability and close/reopen **only their assigned lanes**, see their lane reports & complaints (assigned by an admin after a verified claim) |
| Admin | Dashboard & charts, verification queue (approve / reject / request info), lanes, users & roles, partner claims, complaints, QR generation/printing/revocation, demand heatmap, audit logs |

Public sign-up can only create **Driver** or **Contributor** accounts. Partner and Admin roles are granted by an
admin (the first admin via `supabase/bootstrap_admin.sql`).

## Quick start (preview mode, no backend)

```bash
npm ci
npm run dev        # http://localhost:5173 - shows read-only DEMO DATA
```

Without Supabase variables the app runs in **preview mode**: the map, lane pages, recommendations, filters, language
switching and all form validation work, but sign-in and saving are disabled.

## Full setup

See **[docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md)**. In short:

1. Create a Supabase project; run `supabase/schema.sql`, `functions.sql`, `rls.sql`, `storage.sql`, `seed.sql`
   (in that order) in the SQL editor.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (anon key only).
3. Configure Auth URLs, register your account, then run `supabase/bootstrap_admin.sql`.
4. `npm run dev`, or deploy to Vercel.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` / `npm run preview` | Production build / serve it locally |
| `npm run lint` | ESLint (zero warnings allowed; bans `eval`, `innerHTML`, `dangerouslySetInnerHTML`) |
| `npm test` | Unit + component + **database security tests** (real SQL files run in PGlite) |
| `npm run test:e2e` | Playwright end-to-end tests (preview mode). Needs a browser: `npx playwright install chromium`, or `PW_CHANNEL=msedge` / `chrome` |
| `npm run check:i18n` | Every translation key exists; en/hi/mr have identical keys and placeholders |
| `npm run check:secrets` | Fails on secrets, `.env` files or `dangerouslySetInnerHTML` |
| `npm run audit` | `npm audit` of production dependencies |
| `npm run verify` | lint + i18n + tests + build + secret scan |

## Project layout

```
src/
  components/{common,forms,layout,map,parking,verification}
  context/   hooks/   i18n/{index.js,locales/en|hi|mr.json}
  pages/{guest,public,driver,contributor,lane-partner,admin}
  routes/    services/   utils/   data/   styles/
supabase/    schema.sql functions.sql rls.sql storage.sql seed.sql demo_accounts.sql bootstrap_admin.sql
tests/       unit/ integration/ e2e/ db/ setup.js
docs/        SETUP_GUIDE USER_GUIDE ADMIN_GUIDE SECURITY FORM_VALIDATION QA_CHECKLIST
scripts/     check-secrets.mjs check-i18n.mjs i18n-keys.mjs
```

## Documentation

- [Setup guide](docs/SETUP_GUIDE.md) - Supabase, environment, demo accounts, Vercel
- [User guide](docs/USER_GUIDE.md) - drivers, contributors, lane partners
- [Admin guide](docs/ADMIN_GUIDE.md) - verification, QR stickers, roles, audit
- [Security](docs/SECURITY.md) - OWASP Top 10:2025 mapping, RLS model, limitations
- [Form validation](docs/FORM_VALIDATION.md) - inline validation pattern and rules
- [QA checklist](docs/QA_CHECKLIST.md) - manual test plan for the 20 workflows

## Disclaimer

ParkSmart shows information to help drivers; it does not replace road signs, traffic police instructions or
municipal notifications. Demo data is fictional.
