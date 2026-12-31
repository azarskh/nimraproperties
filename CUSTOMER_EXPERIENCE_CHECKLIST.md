# Nimra customer experience refinement

Release baseline is `92c70ff`. Work here is on `post-batch2/customer-experience`. QA uses synthetic fixtures. Production changes require the complete release checks and verified database and Storage backups.

## Visual review

- Public services and the homepage cards use the configured catalogue when present. The compatibility catalogue shows descriptions and asks for a quote when configuration is unavailable.
- The preview branch defaults to synthetic listings and a disconnected Supabase client. Auth forms, server credentials, workbook export and booking writes are disabled. A local auth fixture can opt in with `NIMRA_LOCAL_AUTH_QA=1` and a loopback Supabase URL.
- The Seeker sign-in and registration links preserve the selected listing or shortlist, and the request checks the account before requesting any estimate. Account recovery directs users to Nimra support while mail delivery is unavailable.
- Draft migration 0062 adds the public fee projection and prevents sample properties from being added to a managed visit. Isolated rollback checked configured fees, disabled services and sample booking rejection. No migrations ran on production.

| Area | Verified work and remaining acceptance |
| --- | --- |
| 1. Design system | Reused existing logo, palette, fonts, controls and motion tokens in the public experience. Cross-role consistency and accessibility review pending. |
| 2. Mobile | Public catalogue and shortlist tested at 390, 768 and 1440 px. Admin, Owner and Seeker mobile review pending. |
| 3. Homepage and navigation | Compact one-line desktop hero, sticky search with shared fields, active Featured collection, guest-accessible service catalogue, Owner banner below FAQ, and Muskaan Labs footer credit. Browser-checked with synthetic records at 1440, 1280, 768 and 390 px. |
| 4. Search and filters | Compact heading, loading count, Grid/List/Map and added furnishing, date and amenity facets. List and location search state browser-checked. Map and new facet data acceptance pending. |
| 5. Cards | Minimal homepage cards and detailed List layout with available specs. Browser-checked with synthetic records. |
| 6. Property details | Aligned desktop gallery, mobile carousel and a common title/action row. Guide details are disclosed on demand. Guest-first account flow and unavailable sample states browser-checked. |
| 7. Shortlist | Separate selection and removal, up to 3, comparison, refresh retention and no visit quote before Continue. Guest browser acceptance passed. A synthetic signed-in session displayed all 201 favourites across API pages. Live signed-in merge acceptance pending. |
| 8. Visit request and distance | Draft 0058 returns a fee for the farthest verified property and preserves existing quotes. Free, paid, unknown, custom and invalid input tested in rollback. Exact default Google Maps place and live request acceptance pending. |
| 9. Seeker dashboard | Recent visit progress and next confirmed visit precede summary counts. Canonical dashboard and deep link browser-checked with a synthetic Seeker session. Live acceptance pending. |
| 10. Guided visits | Existing coordination backend retained. Owner three-stage access progress and quieter Seeker arranging view added. Final itinerary and role-by-role acceptance pending. |
| 11. Exceptions | Existing policies and safeguards retained. Revised and post-payment itinerary acceptance pending. |
| 12. UPI | Existing manual proof and verification retained. Post-update signed-in privacy and retry acceptance pending. No real payment activity. |
| 13. Policies | Draft 0061 applies a 10% Seeker rental discount to new settlements, then eligible visit credit. Rollback verified zero Owner rental brokerage, unchanged resale rates, denial for Seekers, existing signed terms and duplicate credit rejection. Live acceptance and approved wording review pending. |
| 14. Owner workspace | Listing corrections listed ahead of summary metrics. Section-level refinements and signed-in acceptance pending. |
| 15. Listing wizard | Five Owner steps, in-form validation, backward editing, leave warning and existing revision draft action. Browser-checked with a synthetic Owner session and revision-draft regression passed. New application draft persistence and public/Admin step adoption pending. |
| 16. Approval | Existing review queue retained. Dedicated verification presentation and workflow acceptance pending. |
| 17. Revisions | Admin comparison now has a dedicated refreshable route with changed fields and collapsed unchanged photos. Synthetic browser checks exercised remarks validation and versioned correction submission. Published-version and ownership logic is unchanged. Per-field Owner comparison and live end-to-end acceptance pending. |
| 18. Services | Enabled service cards with request dialogs. Draft 0059 projects public summaries and blocks new paid walkthrough requests while retaining history. SQL rollback and synthetic Owner request UI passed. Live service quote and payment workflow pending. |
| 19. Featured | Homepage uses the existing Featured flag. Configured packages, activation and expiry pending. |
| 20. Auth and terminology | Canonical customer paths, legacy redirects retaining query strings, private route indexing headers and Seeker account-help link. Synthetic browser path checks and unit tests passed. Full signed-in flows and manual Owner activation pending. |
| 21. Notifications | Draft 0060 adds persistent recipient-scoped Owner and Seeker notification reads, read-state controls and record links. Rollback tested enquiry and service events, visit proposal gating, per-recipient confirmations, recovery lock and unauthorized writes. Both customer roles passed read, unread and deeplink checks with synthetic browser sessions. Quick replies, promotion events and live acceptance pending. |
| 22. Admin | Existing Batch 2 workspace retained. Guided-visit records show progress and guidance for the current stage, with per-stop access on multi-property tours and request notes collapsed. Admin visit workspace, filters, calendar and detail were browser-checked with synthetic data at all three widths. Live operational acceptance pending. |
| 23. Settings | Existing settings retained. Configuration consolidation and verified default origin pending. |
| 24. FAQ and quality | Searchable grouped FAQ added. Policy examples, accessibility and final review pending. |
| 25. Verification and release | 53 tests passed across 13 files. Isolated PostgreSQL rollback passed for 0058–0061, including booking, receipt privacy and authorization regressions. Browser checks used a local production build and synthetic responses at 390, 768 and 1440 px. They covered public discovery, Owner wizard and service request, Seeker dashboard, and Admin revision review. Live authentication, workbook checks, fresh production backups, migration application and Vercel release pending. |

## References

Reviewed seven authorized local PNGs spanning the homepage, results, Owner overview and guided visit flow. The earlier Admin workspace reference is superseded. The remaining 19 private references are pending delivery. Reference assets are kept outside Git.

The next reference-dependent work is the revised Seeker proposal and checkout states, secure Owner activation, and the full service and promotion lifecycle. The Admin arranging workspace still needs a final pass on action hierarchy with real workflows. Leave payment collection disabled throughout.

## Free guided visits branch

- `feature/free-visits-concierge` starts at the hosted visual-review tree. Its scope is free guided visits and the architectural homepage hero.
- Migration 0063 separates new free requests from earlier bookings. It preserves accepted prices, signed terms and historical payment records. New visits and schedule or itinerary changes use existing access confirmations and calendar protections without a payment or visit agreement step.
- Isolated rollback covered near, far and unknown-distance properties, the three-stop cap, sample and role denial, stale and positive-price writes, revised routes, notifications, reservation replacement and cancellation, and the existing photoshoot UPI flow. It left no QA records.
- The visual preview has no live accounts or booking writes. Browser QA used synthetic preview and loopback fixtures. Production deployment, migration application and live workbook verification are excluded.
- Brokerage settlement still requires the existing agreement record. A new free visit does not create that record. Any separate brokerage acknowledgement for the new flow requires its own scope before release.
