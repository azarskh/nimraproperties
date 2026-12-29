-- Keep workbook access server-only. The browser grants and RLS policies stay unchanged.
grant select (listing_terms, facing, parking, maintenance, deposit, possession_status)
  on public.properties to service_role;
