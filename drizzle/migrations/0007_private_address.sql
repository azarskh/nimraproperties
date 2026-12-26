-- Apply after the public queries stop selecting address.
revoke select (address) on public.properties from anon;
