begin;

-- Operational settings are separate from the publicly readable business settings.
create table public.visit_operations_settings (
  id integer primary key default 1 check (id = 1),
  origin_label text,
  origin_maps_url text,
  upi_id text,
  upi_display_name text,
  upi_qr_object text,
  payment_instructions text,
  opens_at time not null default '09:00',
  closes_at time not null default '19:00',
  working_days smallint[] not null default '{1,2,3,4,5,6,7}',
  visit_minutes integer not null default 30 check (visit_minutes between 5 and 480),
  photoshoot_minutes integer not null default 30 check (photoshoot_minutes between 5 and 480),
  travel_buffer_minutes integer not null default 30 check (travel_buffer_minutes between 30 and 240),
  advance_days integer not null default 14 check (advance_days between 1 and 90),
  minimum_notice_minutes integer not null default 180 check (minimum_notice_minutes between 0 and 1440),
  fee_through_10 integer not null default 0 check (fee_through_10 >= 0),
  fee_through_15 integer not null default 15000 check (fee_through_15 >= fee_through_10),
  fee_through_20 integer not null default 25000 check (fee_through_20 >= fee_through_15),
  fee_through_25 integer not null default 35000 check (fee_through_25 >= fee_through_20),
  fee_through_30 integer not null default 45000 check (fee_through_30 >= fee_through_25),
  check (opens_at < closes_at),
  check (cardinality(working_days) > 0 and working_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  check (origin_maps_url is null or origin_maps_url ~ '^https://((www[.])?google[.]com/maps/|maps[.]app[.]goo[.]gl/)')
);
insert into public.visit_operations_settings default values;
alter table public.visit_operations_settings enable row level security;
revoke all on public.visit_operations_settings from public, anon, authenticated;
grant select, update on public.visit_operations_settings to authenticated;
create policy visit_settings_admin on public.visit_operations_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table public.verified_property_distances (
  property_id uuid primary key references public.properties(id),
  distance_km numeric not null check (distance_km >= 0 and distance_km <= 1000),
  verified_at timestamptz not null default now(),
  verified_by uuid not null references auth.users(id),
  invalidated_at timestamptz,
  quoted_fee_paise integer check (quoted_fee_paise >= 0),
  quote_reason text,
  check (quoted_fee_paise is null or coalesce(length(trim(quote_reason)), 0) >= 5)
);
alter table public.verified_property_distances enable row level security;
revoke all on public.verified_property_distances from public, anon, authenticated;
grant select on public.verified_property_distances to authenticated;
create policy visit_distance_admin on public.verified_property_distances
  for select to authenticated using (public.is_admin());

create function public.verify_property_distance(
  property uuid, kilometres numeric, override_paise integer default null, reason text default null
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required'; end if;
  perform 1 from public.visit_operations_settings
    where id=1 and nullif(trim(origin_label),'') is not null and origin_maps_url is not null for share;
  if not found then raise exception 'Configure the service origin first'; end if;
  perform 1 from public.properties where id=property and deleted_at is null for update;
  if not found then raise exception 'Property unavailable'; end if;
  insert into public.verified_property_distances(property_id,distance_km,verified_by,quoted_fee_paise,quote_reason)
  values(property,kilometres,auth.uid(),override_paise,reason)
  on conflict(property_id) do update set distance_km=excluded.distance_km,
    verified_at=now(),verified_by=excluded.verified_by,quoted_fee_paise=excluded.quoted_fee_paise,
    quote_reason=excluded.quote_reason,invalidated_at=null;
end;
$$;
revoke execute on function public.verify_property_distance(uuid,numeric,integer,text) from public, anon;
grant execute on function public.verify_property_distance(uuid,numeric,integer,text) to authenticated;

create function public.clear_stale_visit_distance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.verified_property_distances set invalidated_at=now()
    where property_id=new.id and invalidated_at is null;
  return new;
end;
$$;
create trigger clear_stale_visit_distance after update of address, locality, city, latitude, longitude
on public.properties for each row when (
  (old.address,old.locality,old.city,old.latitude,old.longitude) is distinct from
  (new.address,new.locality,new.city,new.latitude,new.longitude)
) execute function public.clear_stale_visit_distance();

create function public.clear_distances_on_origin_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.verified_property_distances set invalidated_at=now() where invalidated_at is null;
  return new;
end;
$$;
create trigger clear_distances_on_origin_change after update of origin_label, origin_maps_url
on public.visit_operations_settings for each row when (
  (old.origin_label,old.origin_maps_url) is distinct from (new.origin_label,new.origin_maps_url)
) execute function public.clear_distances_on_origin_change();
revoke execute on function public.clear_stale_visit_distance(),public.clear_distances_on_origin_change() from public, anon, authenticated;

create function public.property_visit_quote(property uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status',case when d.property_id is null then 'unverified'
      when d.quoted_fee_paise is null and d.distance_km>30 then 'custom_quote' else 'priced' end,
    'fee_paise',coalesce(d.quoted_fee_paise,case
      when d.distance_km<=10 then s.fee_through_10
      when d.distance_km<=15 then s.fee_through_15
      when d.distance_km<=20 then s.fee_through_20
      when d.distance_km<=25 then s.fee_through_25
      when d.distance_km<=30 then s.fee_through_30 end)
  )
  from public.properties p cross join public.visit_operations_settings s
  left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
  where p.id=property and p.status='published' and p.deleted_at is null
    and s.id=1;
$$;
revoke execute on function public.property_visit_quote(uuid) from public;
grant execute on function public.property_visit_quote(uuid) to anon, authenticated;

commit;
