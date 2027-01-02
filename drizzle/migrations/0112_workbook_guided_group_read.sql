begin;

-- Restore the existing private workbook export after guided group IDs were added
-- to its appointments projection. This is a column-only service-role grant;
-- anon/authenticated keep their existing restrictions. No business data changes.
grant select (guided_group_id) on public.appointments to service_role;

commit;
