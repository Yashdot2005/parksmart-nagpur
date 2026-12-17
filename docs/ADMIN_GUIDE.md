# Admin guide

All admin actions are performed through database RPCs that re-check that you are an active admin, validate every
input, and write an **append-only audit log** entry.

## Dashboard

Verified lanes, 2W/4W capacity, live reports, pending submissions, open complaints, active contributors and
partners, plus charts: demand (14 days), live availability, submission outcomes, partner activity, capacity by
area and report accuracy (driver reports vs partner confirmations). A notice appears when figures include DEMO DATA.

## Verifying submissions (Verification)

1. Open the queue (oldest first) and pick a submission.
2. **Start review** to lock contributor edits.
3. Check the photos, location and the legal situation using **official signage, traffic police or municipal
   notifications**. Never approve based on the contributor's word alone.
4. Choose one:
   - **Request more info** - the contributor is notified and can answer and resubmit.
   - **Reject** - a reason of at least 10 characters is required and shown to the contributor.
   - **Approve and publish** - correct the name, area, location, capacities, legal hours
     (or *Legal 24 hours*; overnight windows such as 21:00-07:00 are supported, all times Asia/Kolkata) and
     restrictions, then tick *"I have verified that parking is legal…"*.
5. On approval a lane and its first **QR code** are created. The QR image is shown **once**: download or print it
   immediately (only a SHA-256 hash of the token is stored).

## Lanes

Search all lanes (including inactive/unverified). **Edit** updates details, hours, verification status and
visibility (only *approved* lanes can be visible). **Revoke partner** removes a partner from a lane (reason
required).

## QR stickers

1. **QR codes -> Sticker settings**: select lanes (max 100), size, error correction, copies (1-4), area name,
   and confirm that **existing stickers for those lanes will stop working**.
2. Generate: each lane gets a new random 256-bit token; the old token is revoked.
3. **Print A4 sheet** (browser print, 3 per row) and/or **Download PNG** per lane. Tokens exist only in this page;
   leaving the page discards them - regenerate if lost.
4. **Revoke** disables a lane's sticker immediately (reason required).

Stickers encode `https://<site>/q/<token>`; scanning resolves the token server-side, so nobody can derive a lane's
code from its ID.

## Users and roles

Search by name/email, filter by role. **Change role** (reason required) and **Disable / Enable** accounts.
Safeguards enforced in the database: you cannot change your own role or status, the last admin cannot be demoted,
disabled users cannot act, and every change is audited and the user is notified.

## Partner claims

Review pending claims (shop, phone, relationship, message). **Approve** assigns the lane to the applicant and
promotes them to Lane Partner; **Reject** requires a reason. A lane can have one partner.

## Complaints

Filter by status; move complaints to *In review*, *Resolved* or *Dismissed* (a note of 5+ characters is required to
resolve/dismiss and is shared with the reporter). Unresolved *Wrong information* complaints lower a lane's Trust
Score by 10.

## Demand heatmap

Built from anonymous search events rounded to about 100 m (no user IDs). Choose 7 / 30 / 90 days.

## Audit logs

Read-only list of security-relevant events: sign-ins, role/status changes, approvals, rejections, QR generation and
revocation, partner changes, complaint decisions, account deletions and **denied permission attempts**. Logs cannot
be edited or deleted, even by admins. Logs never contain passwords, tokens or QR secrets.

## Operational checklist

- Review the verification queue and open complaints daily.
- Watch audit logs for repeated `permission.denied` events and unusual role changes.
- Rotate stickers (regenerate) if one is copied or vandalised.
- Before launch: remove demo data and demo accounts; confirm Auth URL settings and email confirmation.
