# Batch 1 working checklist

Production baseline: `9c8e52d`. Work branch: `batch1/core-operations`.

- [x] Shared listing age options with legacy values retained, and IST availability presets.
- [x] Default price boundaries and farthest-stop fee rule, with duplicate and oversized itinerary rejection.
- [x] Operational configuration and verified property quote database migration `0028`: rollback-tested, unapplied. Synthetic fixtures verified unauthorized writes are rejected, unconfigured origins cannot verify distances, the pricing boundary is exact, a location change invalidates pricing, and anonymous grants exclude private settings and distance tables.
- [x] Admin distance verification, tariff/operating settings, checkout configuration and quote review wired to managed bookings.
- [x] Managed request and itinerary foundation `0029`: create one existing visit appointment per request, cap stops at three, preserve the request quote and stop snapshots, reject duplicate stops, and return the same appointment on a retried request key. Rollback-tested and unapplied.
- [x] Connect individual visit requests, Saved Properties tour requests, Seeker proposal acceptance, staff grouping approval and scoped Owner access responses. Migration `0031` passed local PostgreSQL rollback tests for role isolation, stale access responses, access confirmation and free tour scheduling. Unapplied.
- [x] Acceptance and terms migration `0030`: rollback-tested against local PostgreSQL with migrations 0000–0029 and synthetic roles. Rejects stale proposals, incorrect terms or fees, administrator acceptance and direct legacy confirmation. A valid free acceptance schedules after owner confirmation. Paid scheduling stays blocked. Unapplied.
- [x] Shared calendar data layer and default 30-minute photoshoot proposal validation in 0032. Local rollback verified exact tour duration, travel-buffer conflicts, cancellation release and 30-minute photoshoots. Unapplied.
- [x] Configurable operations policy, emergency appointment exceptions, verified-payment carryover, cancellation rebooking and Seeker-approved replacement itineraries (`0041–0048`). Local rollback verified a paid replacement, released original slot, price/route consent and unavailable secondary-stop replacement. Paid alternatives with a different fee are held for staff resolution.
- [x] Managed visit UPI settings, QR access, submission, manual verification, payment holds and expiry, cancellation classification and verified refunds (`0033–0034`). Local PostgreSQL rollback passed. No live collection or migration.
- [x] Managed visit quote review and Admin brokerage settlement, direct adjustments and manual receipts (`0035–0036`), tested in rollback. Owner and Seeker acknowledgements record the agreed version and timestamp. Complimentary rebooking eligibility is reported by the server, and the database permits only one late-cancellation rebooking per appointment.
- [x] Owner/Seeker navigation labels, Owner listing acknowledgement and photo choice, registered Owner service enquiries, 30-minute photoshoot checkout, and moderated walkthrough replacements (`0039–0040`, `0045`, `0049`). Local rollback and MP4 duration tests passed. Walkthrough upload is available once the listing exists. This version accepts standard non-fragmented MP4.
- [x] Admin date ranges, status and search filters, appointment sort and pagination, financial filters, Owner and Seeker appointment histories, service history and Seeker brokerage history. Finance and notifications use server-side filtering and pagination. The other directories paginate their existing record queries in the browser.
- [x] Workbook projections for tour stops, visit payments, refunds and brokerage (`0037`). Local workbook mapping tests and scoped service-role grants passed. Live sync pending release.
- [x] Isolated browser preview passed for Admin, Owner and Seeker at 1366 and 390 pixels. Synthetic responses exercised Admin receipt review, Owner access, and Seeker proposal acceptance and payment reference submission.

The listing and pricing checkpoint passed targeted ESLint, formatting, TypeScript, the production build, and 18 focused tests before commit `7fdd5e5`. No Batch 1 migrations have been applied and no Batch 1 code has been deployed.

The distance verification and public quote changes passed formatting, targeted ESLint, TypeScript and the production build. Rollback test: `%TEMP%/nimra-0028-rollback.sql`.

The `0029` rollback test rejected four stops, created one appointment with three stops, returned the same appointment on retry, retained the farthest-stop quote when tariffs changed, and verified that anonymous access is denied. Script: `%TEMP%/nimra-0029-rollback.sql`.

Missing production configuration: public Dhanori landmark, business UPI details, service prices, and final agreement wording. Leave those values unset until supplied.


Rollback harness: local isolated PostgreSQL via PGlite, with synthetic Admin, Owner and Seeker identities and source migrations through 0050. The earlier referenced Supabase production data was never accessed by this harness. Separate cases cover 0030 acceptance, paid expiry/refunds, 0046 rebooking, 0048 alternatives, 0049 video, and 0050 operations/authorization. No Batch 1 migration has been applied. Staging, real sign-in and Storage verification, live workbook sync and financial acceptance are required before release.

## Staging setup for approval

- Use a local Supabase stack where a Docker engine is available, or an existing isolated Supabase project and Vercel preview within an approved free allowance. Load the project's schema and Batch 1 migrations into that database only. Seed synthetic Admin, Owner and Seeker accounts, property photos and walkthroughs. Keep production project credentials out of preview scopes.
- Use a separate Apps Script project and two private disposable workbooks. Set the preview-only variables NIMRA_STAGING_SUPABASE_PROJECT, NIMRA_STAGING_SCRIPT_CLIENT_ID and NIMRA_STAGING_WORKBOOK_OWNER. Use the same workbook owner in the staging script properties, with NIMRA_STAGING_EXPORT_URL, NIMRA_STAGING_OWNER_BOOK_ID and NIMRA_STAGING_SEEKER_BOOK_ID. Run syncNimraStaging manually twice and verify the same stable records, totals and links after a synthetic cancellation and rebooking. The staging entry point rejects the production URL and its workbook IDs.
- Put environment secrets in the preview host configuration or a local untracked environment file. Use test-only payment details and reviewed fixture agreement wording. The production Dhanori landmark, business UPI setup, service pricing and signed-off agreements still need the owner's values.
- Validate actual sign-in, role isolation, signed media and storage permissions, and Google workbook sync before any production migration or promotion. There is no staging environment today, and the local Docker engine was unavailable.

- Follow-up migrations 0051 and 0052 were rollback-tested for complimentary rebooking eligibility and repeat prevention, historical finance pagination, filtering, and role privacy. The synthetic Apps Script run updated an existing row on the second sync and rejected the production URL and export response.

## Managed checkout release order

- Confirm the hosting plan is eligible and record the current production Git and Vercel deployment IDs. Take a restorable database and Storage backup before changing the live schema. Check actual live objects before applying migrations.
- Apply missing migrations through 0053 in order. The unreleased 0041 preserves legacy visit inserts during this window. Leave the existing terms and business settings intact. For paid acceptance testing, use configured test payment details and synthetic bookings.
- Deploy the Batch 1 frontend and check legacy data, free and paid bookings, and Admin receipt review. Verify signed-in Storage access using a different Seeker and an Owner to confirm isolation. Then apply 0054 to require managed checkout. Verify the managed path still works and both legacy roles can no longer insert directly.
- If the frontend must be rolled back after 0054, restore the previous frontend's exact site visit INSERT grants (`grant insert on public.site_visits to anon, authenticated;`) under the existing RLS policies before rolling back the deployment. Preserve managed payment references and evidence while reconciling any in-flight bookings.
