# Owner workspace and discovery checkpoint

Baseline: production GitHub main 94e037e. Its file tree matches the local starting commit 6e5c627. This checkpoint is for review before any production change.

## Implemented

- Admin can combine a newly prepared one-time account link and a current, recoverable private property review link in one WhatsApp draft. Active Owners receive the regular sign-in link and the property review. Retrieving the review uses the non-replacing RPC path. No automatic messages.
- After rightful account activation, a single owned draft opens directly. Multiple drafts or none lead to the dashboard. Signed-in Owners reach the same current Concierge review from their property detail. The existing guest link and optimistic review lock are reused.
- Owner navigation exposes Dashboard, My Properties, Visits and Services. Listing counts, published counts, real views, interests and visits use stored records. Listings retain stable IDs, show draft and review states, and support more than two active entries.
- Bulk availability applies recurring times, duration and unavailable dates atomically to the selected Owner's current listings. Existing access instructions and appointments remain intact. A linked active draft review keeps its token and advances the review revision when its availability changes.
- Homepage, Explore and Seeker intake offer the seven discovery types. SQL maps legacy listings for both public search and Concierge matching without changing stored categories or configurations. Legacy URL filters remain applicable. The derived field is excluded from the existing private review digest.
- Shared amenities now separate inside-property features, current facility choices and legacy recorded values. Pune locality suggestions use a static list with manual entry. Public and Admin submission carry city and society name, and Admin conversion preserves them. Current-location selection is opt-in in the existing Admin map picker.

## Owner listing and review continuation

- Public listing, Owner authoring and revision, Admin creation and editing, and the existing private review use six steps and shared property type, location, terms and documentation fields. Legacy listings retain their stored property types. The new type selector can retain an exact configuration for larger apartments and independent houses.
- Optional PIN, Maps link, coordinates, occupancy, loan, follow-up and document declarations persist privately. The Admin property detail has per-item verification and history. Public search and property responses continue to use the approved public projection.
- The current private review supports save without submission and signed-in, tokenless photo editing. Existing guest review capabilities still work. The media write uses the same revision lock and verifies ownership server-side. Existing dashboard walkthrough upload stays separate from the private photo editor.
- Owner property details have Activity, Visit availability and Services. The Owner agenda reads booked visits and photoshoots and limits tours to that Owner's own stop. Enquiry and interest notifications open the relevant listing. Availability edits advance an open draft review without replacing its link or changing bookings.
- The private workbook export appends readiness counts to the existing property row. Stable IDs, prior headers and field order are preserved. Exact location, loan and document answers are excluded.

## Release order and recovery

Use a fresh verified private production backup before approved release. Apply 0089, 0090, 0091, 0092 and 0093 in order, after checking which objects already exist. Deploy the frontend only after the new RPCs and grants are verified. If frontend rollback is required, restore the predecessor artifact and retain the additive schema and historical records. No approval to release production has been exercised here.

## Verified locally

- A local restore of a private database archive passed the 0088–0093 transaction rehearsal and left the new functions and synthetic rows absent after rollback. Fixture coverage includes more than two properties per Owner, discovery type mapping, ownership denial, schedule edits with existing review links, stale revisions, tokenless photo SQL operations, document value validation, Admin verification invalidation and interest notifications. The restore excluded provider ACLs, managed event triggers and Vault. Live anonymous access to the legacy private data and media attachment was checked read-only.
- The public Owner draft is saved in the current tab. Existing linked Owner reviews support server-side private drafts. No new public upload or account creation was attempted on the live service.
- Controlled Chromium and component tests supplement local PostgreSQL. Connected synthetic Auth activation, actual object uploads, signed-in Admin/Owner portal checks and Apps Script workbook synchronization require a safely isolated connected test environment or a separately authorized release smoke test. No production writes occurred.
