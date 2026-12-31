# Nimra customer experience refinement

Release baseline is `92c70ff`. Work here is on `post-batch2/customer-experience`. QA uses synthetic fixtures. Production changes require the complete release checks and verified database and Storage backups.

| Area | Verified work and remaining acceptance |
| --- | --- |
| 1. Design system | Reused existing logo, palette, fonts, controls and motion tokens in the public experience. Cross-role consistency and accessibility review pending. |
| 2. Mobile | Public catalogue and shortlist tested at 390, 768 and 1440 px. Admin, Owner and Seeker mobile review pending. |
| 3. Homepage and navigation | Search-first homepage, active Featured collection, enabled service summaries, compact header and footer credit. Browser-checked with synthetic records. |
| 4. Search and filters | Compact heading, loading count, Grid/List/Map and added furnishing, date and amenity facets. List and location search state browser-checked. Map and new facet data acceptance pending. |
| 5. Cards | Minimal homepage cards and detailed List layout with available specs. Browser-checked with synthetic records. |
| 6. Property details | Guided-visit action and mobile sticky bar updated. Mobile request dialog browser-checked. Remaining media and section hierarchy pending. |
| 7. Shortlist | Separate selection and removal, up to 3, comparison, refresh retention and no visit quote before Continue. Guest browser acceptance passed. Signed-in merge acceptance pending. |
| 8. Visit request and distance | Draft 0058 returns a fee for the farthest verified property and preserves existing quotes. Free, paid, unknown, custom and invalid input tested in rollback. Exact default Google Maps place and live request acceptance pending. |
| 9. Seeker dashboard | Recent visit progress and next confirmed visit precede summary counts. Canonical dashboard and deep link browser-checked with a synthetic Seeker session. Live acceptance pending. |
| 10. Guided visits | Existing coordination backend retained. Owner three-stage access progress and quieter Seeker arranging view added. Final itinerary and role-by-role acceptance pending. |
| 11. Exceptions | Existing policies and safeguards retained. Revised and post-payment itinerary acceptance pending. |
| 12. UPI | Existing manual proof and verification retained. Post-update signed-in privacy and retry acceptance pending. No real payment activity. |
| 13. Policies | General public FAQ added. Rental discount calculation, agreement version integration and settlement acceptance pending. |
| 14. Owner workspace | Listing corrections listed ahead of summary metrics. Section-level refinements and signed-in acceptance pending. |
| 15. Listing wizard | Five Owner steps, in-form validation, backward editing, leave warning and existing revision draft action. Browser-checked with a synthetic Owner session and revision-draft regression passed. New application draft persistence and public/Admin step adoption pending. |
| 16. Approval | Existing review queue retained. Dedicated verification presentation and workflow acceptance pending. |
| 17. Revisions | Admin comparison now has a dedicated refreshable route with changed fields and collapsed unchanged photos. Synthetic browser checks exercised remarks validation and versioned correction submission. Published-version and ownership logic is unchanged. Per-field Owner comparison and live end-to-end acceptance pending. |
| 18. Services | Enabled service cards with request dialogs. Draft 0059 projects public summaries and blocks new paid walkthrough requests while retaining history. SQL rollback and synthetic Owner request UI passed. Live service quote and payment workflow pending. |
| 19. Featured | Homepage uses the existing Featured flag. Configured packages, activation and expiry pending. |
| 20. Auth and terminology | Canonical customer paths, legacy redirects retaining query strings, private route indexing headers and Seeker account-help link. Synthetic browser path checks and unit tests passed. Full signed-in flows and manual Owner activation pending. |
| 21. Notifications | Existing Admin flow retained. Cross-role persistent notifications, templates and acceptance pending. |
| 22. Admin | Existing Batch 2 workspace retained. Task-first and focused appointment layouts and signed-in acceptance pending. |
| 23. Settings | Existing settings retained. Configuration consolidation and verified default origin pending. |
| 24. FAQ and quality | Searchable grouped FAQ added. Policy examples, accessibility and final review pending. |
| 25. Verification and release | 53 tests passed across 13 files. Isolated PostgreSQL rollback passed for 0058 and 0059 along with existing booking/payment checks. Synthetic browser checks passed for homepage, List and shortlist at 390, 768 and 1440 px, plus the property request on mobile. Full signed-in workflows, workbook checks, production backups, migration application and Vercel release pending. |

## References

Reviewed seven authorized local PNGs spanning the homepage, results, Owner overview and guided visit flow. The earlier Admin workspace reference is superseded. The remaining 19 private references are pending delivery. Reference assets are kept outside Git.
