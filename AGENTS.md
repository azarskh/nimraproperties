# Nimra Properties working notes

- Keep Supabase as the application backend. Preserve existing tables and functionality; schema changes must be additive unless the owner explicitly approves otherwise.
- Never expose the Supabase service-role key in client code or a `VITE_` variable.
- Enforce seller ownership, listing limits, and administrator access in Supabase policies or trusted server/database functions, not only in the UI.
- Run the `nimra-ui-ux-code-review` skill after substantial route, workflow, authentication, permission, data, or layout changes.
- Do not push to GitHub or deploy to a hosting provider unless the owner requests it.

