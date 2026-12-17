# QA checklist

Use this list on a **staging** Supabase project with the demo accounts (see SETUP_GUIDE §7). Automated coverage is
noted per item: **U** = unit, **C** = component, **D** = database (PGlite, real SQL), **E** = Playwright e2e,
**M** = manual only.

## Automated suites

```bash
npm run lint            # ESLint, zero warnings
npm run check:i18n      # translation keys/placeholders
npm test                # U + C + D (≈160 tests)
npm run test:e2e        # E (preview mode, desktop + mobile)
npm run build && npm run check:secrets && npm run audit
```

## The 20 workflows

| # | Workflow | Steps | Expected | Cov. |
| - | --- | --- | --- | --- |
| 1 | First visit | Open `/` in a private window | Language chooser; choice persists after reload | E |
| 2 | Guest discovery | Filter by area, 2W/4W, "Legal right now"; open a lane | Only verified lanes; correct marker colours; DEMO DATA label | E, M |
| 3 | Best Near Me | Allow location near Sitabuldi | Top 3 with explanation; not-legal/closed lanes last | U |
| 4 | Legal hours | Check an overnight lane (21:00-07:00) at 23:00 and 12:00 IST | Legal / not legal with correct times | U |
| 5 | Registration | Submit empty, then invalid, then valid | Inline one-line errors, summary, focus first field; confirmation email | C, E |
| 6 | Login / logout / all devices | Wrong password ×5, then correct | Generic error, back-off message; sign-out everywhere ends other sessions | C, M |
| 7 | Password reset | Forgot password -> email link -> new password | Link works once; weak password rejected inline | M |
| 8 | Report availability | Report "Limited" twice within 2 min | Second report blocked with cooldown; report expires after 30 min | U, D |
| 9 | Check-in / check-out | Manual check-in, try a second check-in, check out | One open session only; history updated | U, D |
| 10 | QR check-in | Scan sticker on phone | Lane opens; "QR verified" check-in; revoked code shows help text | D, M |
| 11 | Favourites | Save / remove lane | Appears on dashboard | D |
| 12 | Complaint | Submit with short description | Inline error; then success toast and admin sees it | C, D |
| 13 | Suggest lane | Submit with photo > 5 MB, a renamed .txt, location outside Nagpur, capacities 0/0 | Each error inline under its field | U, C, M |
| 14 | Submission review | Admin: start review -> request info -> contributor answers -> approve | Status changes, notifications, lane published with QR | D, M |
| 15 | Rejection | Admin rejects with 5-char reason, then 10+ | Inline error, then rejected with reason visible to contributor | U, D |
| 16 | Partner claim | Driver claims lane -> admin approves | User becomes Lane Partner for that lane only | D |
| 17 | Partner actions | Confirm availability; close for 8 days; close for 2 h; reopen | 8 days rejected inline; closure shown on map; trust +10 | U, D |
| 18 | Role management | Admin changes own role; demotes last admin; promotes driver with reason | First two blocked; third audited + notified | U, D |
| 19 | QR stickers | Generate for 3 lanes, print A4, download PNG, revoke one | Old stickers invalid after regeneration; revoked code fails | D, M |
| 20 | Delete account | Profile -> type DELETE | Account removed; cannot sign in; audit entry | D |

## Security checks

- [ ] As a driver, call `admin_set_user_role` from the browser console with the anon client -> `{"error":"forbidden"}` and a `permission.denied` audit entry (D).
- [ ] As a partner, `partner_set_closure` on a lane you do not own -> forbidden (D).
- [ ] `select * from profiles` as anon -> no rows / permission denied (D).
- [ ] Try updating `profiles.role` directly via PostgREST -> blocked (D).
- [ ] Try `update audit_logs` / `delete` -> blocked (D).
- [ ] Upload to another user's storage folder -> blocked (D).
- [ ] Response headers on the deployed site include CSP, HSTS, X-Frame-Options, nosniff (M).
- [ ] `/login?next=https://evil.example` after sign-in stays on the site (C).
- [ ] Lane name `<img src=x onerror=alert(1)>` renders as text (M).
- [ ] `npm run check:secrets` passes; built bundle contains no service-role key (automated).

## Responsive and accessibility

- [ ] No horizontal scrolling at 320, 360, 375, 430, 768, 1024 and 1440 px on the public pages (E) and on
      dashboard/admin pages (M).
- [ ] Touch targets ≥ 44 px; bottom navigation on phones (Map / Scan / History / Profile for drivers).
- [ ] Keyboard: visible focus, skip link, modal focus trap and Escape, forms usable without a mouse.
- [ ] Screen reader: errors announced via `aria-describedby`; summary uses `role="alert"`.
- [ ] Reduced motion respected.
- [ ] All screens in English, हिन्दी and मराठी, no missing keys (`npm run check:i18n`).

## Before launch

- [ ] Remove demo data and demo accounts.
- [ ] Supabase Auth: email confirmation on, Site URL / redirect URLs set, password minimum 8.
- [ ] First admin created with `bootstrap_admin.sql`.
- [ ] Alerts configured for `permission.denied` spikes (see SECURITY.md).
