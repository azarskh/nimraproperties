# Batch 1 working checklist

Production baseline: `9c8e52d`. Work branch: `batch1/core-operations`.

- [x] Shared listing age options with legacy values retained, and IST availability presets.
- [x] Default price boundaries and farthest-stop fee rule, with duplicate and oversized itinerary rejection.
- [x] Operational configuration and verified property quote database migration `0028`: rollback-tested, unapplied. Synthetic fixtures verified unauthorized writes are rejected, unconfigured origins cannot verify distances, the pricing boundary is exact, a location change invalidates pricing, and anonymous grants exclude private settings and distance tables.
- [ ] Connect Admin verification and configuration to the application. Admin distance entry and the public quote display are wired in the working tree. Settings editing and full quote lifecycle verification remain open.
- [ ] Connect approved prices to owner access coordination, individual visits, tours, and the shared calendar. Persist accepted prices and enforce scheduling constraints.
- [ ] Manual UPI submission and verification, expiry, cancellation, and refunds.
- [ ] Brokerage acknowledgement, settlement, eligible visit fee adjustments, and financial tracking.
- [ ] Owner and Seeker terminology, photographs or photoshoot requests, moderated video, and service catalogue.
- [ ] Admin daily operations, role-specific screens, filters, and history.
- [ ] Extend and verify existing workbook integration.
- [ ] Cross-role browser, database, security, and final build verification before publishing.

The listing and pricing checkpoint passed targeted ESLint, formatting, TypeScript, the production build, and 18 focused tests before commit `7fdd5e5`. No Batch 1 migrations have been applied and no Batch 1 code has been deployed.

The distance verification and public quote changes passed formatting, targeted ESLint, TypeScript and the production build. Rollback test: `%TEMP%/nimra-0028-rollback.sql`.

Missing production configuration: public Dhanori landmark, business UPI details, service prices, and final agreement wording. Leave those values unset until supplied.
