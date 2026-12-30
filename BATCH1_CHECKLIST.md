# Batch 1 working checklist

Production baseline: `9c8e52d`. Work branch: `batch1/core-operations`.

- [x] Shared listing age options with legacy values retained, and IST availability presets.
- [x] Default price boundaries and farthest-stop fee rule, with duplicate and oversized itinerary rejection.
- [x] Operational configuration and verified property quote database migration `0028`: rollback-tested, unapplied. Synthetic fixtures verified unauthorized writes are rejected, unconfigured origins cannot verify distances, the pricing boundary is exact, a location change invalidates pricing, and anonymous grants exclude private settings and distance tables.
- [ ] Connect Admin verification and configuration to the application. Admin distance entry and the public quote display are wired in the working tree. Settings editing and full quote lifecycle verification remain open.
- [x] Managed request and itinerary foundation `0029`: create one existing visit appointment per request, cap stops at three, preserve the request quote and stop snapshots, reject duplicate stops, and return the same appointment on a retried request key. Rollback-tested and unapplied.
- [ ] Connect managed requests to Seeker and Admin screens, coordinate each stop with its owner, and add proposal acceptance, accepted price locking and scheduling constraints. The legacy scheduler is blocked from confirming managed bookings until this flow is implemented.
- [x] Acceptance and terms migration `0030`: rollback-tested against local PostgreSQL with migrations 0000–0029 and synthetic roles. Rejects stale proposals, incorrect terms or fees, administrator acceptance and direct legacy confirmation. A valid free acceptance schedules after owner confirmation. Paid scheduling stays blocked. Unapplied.
- [ ] Manual UPI submission and verification, expiry, cancellation, and refunds.
- [ ] Brokerage acknowledgement, settlement, eligible visit fee adjustments, and financial tracking.
- [ ] Owner and Seeker terminology, photographs or photoshoot requests, moderated video, and service catalogue.
- [ ] Admin daily operations, role-specific screens, filters, and history.
- [ ] Extend and verify existing workbook integration.
- [ ] Cross-role browser, database, security, and final build verification before publishing.

The listing and pricing checkpoint passed targeted ESLint, formatting, TypeScript, the production build, and 18 focused tests before commit `7fdd5e5`. No Batch 1 migrations have been applied and no Batch 1 code has been deployed.

The distance verification and public quote changes passed formatting, targeted ESLint, TypeScript and the production build. Rollback test: `%TEMP%/nimra-0028-rollback.sql`.

The `0029` rollback test rejected four stops, created one appointment with three stops, returned the same appointment on retry, retained the farthest-stop quote when tariffs changed, and verified that anonymous access is denied. Script: `%TEMP%/nimra-0029-rollback.sql`.

Missing production configuration: public Dhanori landmark, business UPI details, service prices, and final agreement wording. Leave those values unset until supplied.
