# Nimra Properties

Nimra Properties is a property discovery and seller-listing portal for Pune.

## Architecture

- **Frontend and server rendering:** React 19, TanStack Start, Vite, Tailwind CSS.
- **Backend:** The existing independently managed Supabase project (Auth, Postgres, Storage, and row-level security).
- **Hosting target:** Vercel through TanStack Start and Nitro.
- **Source control:** GitHub when the repository is connected and the changes are ready to publish.

The application does not require Lovable Cloud or a second backend.

## Current routes

### Public

- `/` — home
- `/properties` and `/properties/$slug` — public search and property details
- `/list-property` — property submission followed by seller account setup
- `/seller/login` — seller sign-in and sign-up
- `/seller/dashboard` — a seller’s own submissions, statuses, and basic interest counts
- `/about` and `/contact`

### Admin

- `/admin/login` — administrator sign-in
- `/admin/dashboard` — overview and recent applications
- `/admin/applications` — review, approve, request changes, reject, and create a draft listing
- `/admin/sellers` — seller accounts, linked submissions, and temporary-password support
- `/admin/properties` and `/admin/properties/new` — publish listings and create Nimra-managed drafts

Only published properties appear on the public portal. Seller submissions and account records are protected by Supabase RLS.

## Local development

Install dependencies with the repository’s package manager, then run:

```sh
npm run dev
```

The local Vite server uses port `8080`.

## Environment variables

See `.env.example`. Configure these in local development and in the hosting provider:

- `VITE_SUPABASE_URL` — public Supabase project URL
- `VITE_SUPABASE_PUBLISHABLE_KEY` — public publishable key
- `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` — server-side Supabase client
- `SUPABASE_SERVICE_ROLE_KEY` — server-only key for admin-assisted temporary password changes; never prefix with `VITE_`
- `SUPABASE_DB_URL` — database connection used only for migrations and Drizzle

The local `.env.local` currently has no `SUPABASE_SERVICE_ROLE_KEY`, so the temporary-password admin action will need that server secret before it can run.

Seller self-sign-up without email delivery requires email confirmation to be disabled in the Supabase Auth settings. Password-reset emails still need SMTP; the initial recovery path is an admin-issued temporary password. The app does not store passwords in its seller profile table.

## Database

The existing schema is kept in place. `drizzle/migrations/0001_seller_accounts.sql` adds seller profiles, links users to applications and properties, protects seller-owned reads/uploads, and enforces the two-active-listing limit in a database function. It was applied additively to the current Supabase project.

The first admin account does not exist yet. Create the owner user in Supabase Auth, then run `supabase/bootstrap_admin.sql` in the Supabase SQL Editor to assign the existing admin role. That script does not create an account or set a password.

## Build and review

```sh
npm run build
npm run lint
npx tsc --noEmit
```

Do not publish to GitHub or deploy to Vercel until the changes have been reviewed and the initial Supabase admin account is configured.

