# Form validation

Every form in ParkSmart uses the same pattern: **professional, one-line, inline validation** directly under the
field, translated into the user's language, and re-validated by the database.

## Building blocks

| File | Role |
| --- | --- |
| `src/utils/validation.js` | All Zod schemas and field builders. Messages are **i18n keys** (one short line each). |
| `src/hooks/useZodForm.js` | React Hook Form + Zod resolver with the shared behaviour below. |
| `src/components/forms/FormField.jsx` | `FormField` (render-prop), `TextField`, `PasswordField`, `TextAreaField`, `SelectField`, `CheckboxField`, `RadioCardGroup` - label, required marker, hint, counter and error wiring. |
| `src/components/forms/FieldError.jsx` | The one-line error under a field (icon + translated text, `id="<field>-error"`). |
| `src/components/forms/FormErrorSummary.jsx` | Short `role="alert"` summary at the top after a failed submit ("Please fix 2 fields below.") or a form-level server message. |
| `src/utils/errorHandler.js` | Maps server/network errors to i18n keys and, where possible, to the field that caused them. |

## Behaviour (all forms)

1. **When:** a field is validated when it loses focus (`onTouched`); after that it re-validates on every change, so
   the error disappears as soon as the value is correct. On submit **every** field is validated.
2. **Where:** the message appears directly under the field, one line, red text with an icon. The field gets a red
   border and `aria-invalid="true"`; `aria-describedby` points to the hint and the error so screen readers announce
   them.
3. **After a failed submit:** an error summary appears at the top, focus moves to the first invalid field and it is
   scrolled into view. Valid values are kept.
4. **Cross-field rules** (password confirmation, "at least one 2W or 4W space", legal hours, closure window) appear
   together with the other field errors - not only after everything else is valid.
5. **Submitting:** the button shows a spinner and is disabled; an in-flight guard prevents double submission.
6. **Success:** a toast confirms the action (or the page moves to the next step).
7. **Server errors:** business errors from the database (e.g. duplicate location, invalid field) are mapped to the
   relevant field; anything else becomes one short form-level message. Raw database errors are never shown.
8. **Language:** messages are i18n keys, so switching language translates visible errors immediately.

## Rules by form

| Form | Key rules (client) | Enforced again in the database |
| --- | --- | --- |
| Register | name 2-80 letters; valid email; optional Indian mobile `[6-9]` + 9 digits; account type Driver/Contributor only; password 8-72 with upper, lower, digit; confirmation matches; privacy accepted | role limited to driver/contributor by trigger; Supabase password policy |
| Login | email format, password required; back-off after 5 failures | Supabase Auth rate limits; generic errors |
| Forgot / reset password | valid email; new password policy + confirmation | Supabase Auth |
| Profile | name, optional phone, vehicle 2W/4W, language en/hi/mr | column grants + `update_profile` checks |
| Delete account | must type `DELETE` | `delete_my_account` (last admin protected) |
| Suggest lane / edit submission | lane name 3-120 (letters, digits, basic punctuation); area; location inside Nagpur bounds (20.9-21.3 N, 78.9-79.3 E); capacities whole numbers 0-200 with at least one > 0; restrictions/notes ≤ 500, observations ≤ 1000; 1-3 photos JPG/PNG/WebP ≤ 5 MB with real image content (magic bytes); response required (5-1000) when admin requested info | `submit_zone` / `update_submission`: same limits, duplicate within 25 m, 5 per day, editable states only, photo paths must be the caller's own uploads; bucket MIME/size limits |
| Availability report | status required; note ≤ 200; 2-minute cooldown per lane shown inline | `report_availability`: cooldown, 30/hour, legal + approved lane |
| Complaint | category required; description 10-1000; optional valid lane | `submit_complaint`: 10/day |
| Partner claim | lane required; shop name 2-120; valid mobile; relationship; confirmation | `submit_partner_claim`: approved lane without partner, 3 pending max |
| Partner confirm / closure | status available/limited/full; closure end in the future and ≤ 7 days; reason 5-200 | `report_availability` (partner source), `partner_set_closure` (own lanes only) |
| Admin approval | all lane fields; legal hours both set and different (overnight allowed) or "Legal 24 hours"; legality confirmation required | `admin_approve_submission` |
| Admin rejection / request info | reason 10-500 | `admin_reject_submission` / `admin_review_submission` |
| Zone edit | as approval + road notes; visible only when approved | `admin_update_zone` + verification trigger |
| User management | role required, differs from current, not yourself; reason 5-300 | `admin_set_user_role` / `admin_set_user_disabled` (last admin, self-change) |
| Claim decision / complaint resolution | decision required; reason/note required to reject/resolve/dismiss | `admin_decide_claim` / `admin_update_complaint` |
| QR settings | 1-100 lanes; size; error correction; copies 1-4; regeneration confirmed | `admin_generate_qr` |
| QR revoke | reason 5-300 | `admin_revoke_qr` |

## Adding a new form

```jsx
const form = useZodForm(mySchema, { defaultValues, fieldMap: { db_column: 'formField' } });
const onSubmit = form.submit(async (values) => {
  await myService(values);
  toast.success('my.successKey');
});

<form onSubmit={onSubmit} noValidate>
  <FormErrorSummary submitFailed={form.submitFailed} errorCount={form.errorCount} formError={form.formError} />
  <TextField form={form} name="title" label={t('my.title')} required />
  <Button type="submit" loading={form.formState.isSubmitting}>{t('common.saveChanges')}</Button>
</form>
```

1. Add the schema to `validation.js` using i18n keys as messages.
2. Add the keys to `en.json`, `hi.json` and `mr.json` (`npm run check:i18n` verifies parity).
3. Enforce the same rules in the RPC / constraints - never rely on the browser.
4. Add tests (`tests/unit/validation.test.js`, `tests/integration/forms.test.jsx`).
