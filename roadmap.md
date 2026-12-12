# Nimra Properties roadmap

## Implemented

- Public home, property search, property details, About, and Contact pages.
- Seller sign-up/sign-in, persistent sessions, seller dashboard, property-photo upload, and two-active-listing enforcement.
- Admin login, overview, seller application review, seller account list, temporary-password workflow, manual property entry, and publish/unpublish controls.
- Additive seller ownership and profile migration against the existing Supabase project.
- Native TanStack Start + Nitro Vite configuration for Vercel; Lovable preview auth and error-reporting hooks removed.
- UI/UX and code review skill available at `nimra-ui-ux-code-review`.

## Setup needed before end-to-end testing

- Confirm Supabase email confirmation is disabled for no-SMTP seller sign-up.
- Create the owner Auth user and run `supabase/bootstrap_admin.sql` to grant the admin role.
- Add `SUPABASE_SERVICE_ROLE_KEY` to the server environment before using admin-issued temporary passwords.
- Create a test seller account and submit a sample property; then verify review and publish from the admin portal.
- Configure Vercel environment variables and connect GitHub when ready to publish.

## Later improvements

- Expand admin property editing and seller-submitted changes after review.
- Add detailed analytics and more admin modules (site visits, photo shoots, payments, packages, activity logs, and settings).
- Configure custom SMTP if sellers should recover passwords by email.

