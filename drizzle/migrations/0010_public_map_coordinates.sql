begin;
-- Snap exact pins to a roughly kilometre-sized grid before any public read.
alter table public.properties
  add column public_latitude double precision generated always as
    (round(latitude::numeric, 2)::double precision) stored,
  add column public_longitude double precision generated always as
    (round(longitude::numeric, 2)::double precision) stored;
grant select (public_latitude, public_longitude) on public.properties to anon;
create index properties_public_map on public.properties(public_latitude, public_longitude)
  where status = 'published';
commit;
