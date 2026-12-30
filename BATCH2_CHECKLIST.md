# Batch 2 — Editorial UI and guided booking

Baseline: production commit `46a9454`. Working branch: `batch2/editorial-experience`.
Keep existing production data, real payment settings and outbound communications out of QA.

## Implementation

- [x] Inspect the existing code and deployed public layout before editing. The initial browser audit passed the public homepage and catalogue at desktop and tablet widths. One tablet listing capture timed out.
- [x] Preserve the logo, IBM Plex Sans, existing imagery, brand colours and route protections. Reuse Embla for featured properties and the main photo gallery, with navigation buttons, swipe, keyboard control and reduced motion.
- [x] Add a reusable Admin record table/card layout for Applications, Property Listings, Owners, Seekers, guest contacts, Enquiries, Site Visits, Photoshoots and Finance. Keep native record links and existing pagination.
- [x] Add Admin, Owner and Seeker mobile navigation with a More sheet. Keep existing desktop navigation and sign-out controls.
- [x] Lead the Admin overview with work requiring attention. Put the finance register on its own Admin route. Use IST for notification dates.
- [x] Separate Site Visit settings from the operational toolbar. Consolidate schedule/pricing and origin/checkout configuration in one settings entry. Keep Admin availability linked from settings and show the distance invalidation warning.
- [x] Default Site Visits to Action required. Add a filter drawer with Apply/Reset and applied chips. Preserve search, sort, date filter and List/Calendar.
- [x] Default Photoshoots to Action required and separate service configuration from appointment filters. Keep the desktop week grid, and give narrow viewports a weekly agenda with access to the timed day view.
- [x] Add public catalogue filter chips. Preserve existing mobile filter drawer, Grid/Map, availability, signed media and favourites.
- [x] Explain the guided journey and fee before submitting a request. Show verified per-listing fees where available and keep unknown quotes visibly pending.
- [x] Add migration 0055 for the new tariff. Preserve changed custom bands and already-accepted quotes. Add one bounded quote read for catalogue rows.
- [x] Add migration 0056 for Owner access before Seeker review. Reuse existing acceptance, conflict checks and payment verification. Automatically schedule a ready free booking or an eligible replacement with carried verified payment.
- [x] Add migration 0057 for Seeker enquiry references and dedicated detail navigation. Expose only the signed-in Seeker's own enquiry fields.
- [x] Preserve the checkout proof and manual receipt review. Clarify pending verification, provide the full agreement progressively, and show the brokerage adjustment example.
- [x] Group record filters behind one drawer across Admin directories. Keep search and filter state when returning from details. Preserve Photoshoot search, sort and filter state. Use the Owner terminology and IST dates on updated detail pages.
- [ ] Review every affected area on desktop, tablet and mobile. Retest full workflows and role isolation in the existing environment before release.

## Verification and release

- [x] TypeScript, targeted lint/formatting, automated suite and production build. The suite covers 48 tests across 12 files.
- [x] Synthetic browser review at 390, 768 and 1440 pixels for Home, Catalogue, Listing, Admin, Owner and Seeker. Checked Visit Settings, filter apply, calendar navigation, Finance, Enquiry details, gallery and mobile role menus. These captures and interactions use a local fixture, not production sign-in.
- [x] Local database rollback tests cover tariff boundaries, quotes, ownership, Owner access before Seeker review, auto-confirmation, paid proof and receipt checks, expiry/refund and verified payment carryover. Added rollback coverage for Seeker enquiry ownership and the bounded public quote read.
- [x] Rehearse 0055–0057 against the live schema in a rollback transaction. The migrations and release guards passed without leaving schema changes. The fresh database archive passed integrity checks and all 14 Storage objects passed local checksum verification. A full restore was not performed.
- [x] Before release, open synthetic visit SV-2026-0005 under the existing signed-in Admin. Sign in as a synthetic Owner and Seeker with the updated build and verify their roles and appointment isolation against actual Supabase. Check the existing scheduled Apps Script executions and successful writes recorded in both private workbooks without triggering a manual sync.
- [ ] Complete authenticated acceptance of the changed screens and regression-test the existing listing, calendar, service, financial and workbook flows. Then confirm production alias, Git commit and live migration state as part of release. No real collection. No live Batch 2 migrations have been applied.
