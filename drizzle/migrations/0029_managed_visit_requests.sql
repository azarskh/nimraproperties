begin;

create table public.managed_visit_requests (
  appointment_id uuid primary key references public.appointments(id),
  buyer_id uuid not null references public.buyer_profiles(user_id),
  request_key uuid not null,
  property_ids uuid[] not null,
  quoted_fee_paise integer check (quoted_fee_paise >= 0),
  quote_status text not null check (quote_status in ('unverified','custom_quote','priced')),
  created_at timestamptz not null default now(),
  unique (buyer_id,request_key),
  check (cardinality(property_ids) between 1 and 3),
  check (array_position(property_ids,null) is null),
  check ((quote_status='priced') = (quoted_fee_paise is not null))
);

create table public.managed_visit_stops (
  appointment_id uuid not null references public.managed_visit_requests(appointment_id),
  property_id uuid not null references public.properties(id),
  position smallint not null check (position between 1 and 3),
  property_reference text,
  listing_title text not null,
  locality text not null,
  distance_km numeric,
  quoted_fee_paise integer check (quoted_fee_paise >= 0),
  primary key (appointment_id,position),
  unique (appointment_id,property_id)
);

alter table public.managed_visit_requests enable row level security;
alter table public.managed_visit_stops enable row level security;
revoke all on public.managed_visit_requests, public.managed_visit_stops from public, anon, authenticated;
grant select on public.managed_visit_requests, public.managed_visit_stops to authenticated;
create policy managed_visit_request_read on public.managed_visit_requests for select to authenticated
  using (public.is_admin() or (public.customer_kind()='buyer' and buyer_id=auth.uid()));
create policy managed_visit_stop_read on public.managed_visit_stops for select to authenticated
  using (exists(select 1 from public.managed_visit_requests r
    where r.appointment_id=managed_visit_stops.appointment_id));

create function public.request_managed_visit(
  itinerary uuid[], preferred_date date, preferred_time time, request_key uuid, remarks text default ''
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  customer public.buyer_profiles;
  settings public.visit_operations_settings;
  appointment uuid;
  visit uuid;
  count_stops integer;
  missing integer;
  furthest numeric;
  has_custom boolean;
  fee integer;
  state text;
  prior public.managed_visit_requests;
  preferred_instant timestamptz;
begin
  if public.customer_kind() <> 'buyer' then raise exception 'Seeker account required'; end if;
  if itinerary is null or cardinality(itinerary) not between 1 and 3
    or array_ndims(itinerary) is distinct from 1 or array_lower(itinerary,1) is distinct from 1
    or array_position(itinerary,null) is not null
    or cardinality(itinerary) <> (select count(distinct id) from unnest(itinerary) as p(id))
    or preferred_date is null or preferred_time is null or request_key is null
  then raise exception 'Choose one to three distinct properties and a preferred time'; end if;

  -- Serialize retries for this seeker and request key without locking unrelated customers.
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text), hashtext(request_key::text));
  select r.* into prior from public.managed_visit_requests r
    where r.buyer_id=auth.uid() and r.request_key=request_managed_visit.request_key;
  if found then
    if prior.property_ids <> itinerary then raise exception 'Request key already used for another itinerary'; end if;
    return prior.appointment_id;
  end if;

  select * into strict customer from public.buyer_profiles where user_id=auth.uid();
  select * into strict settings from public.visit_operations_settings where id=1 for share;
  preferred_instant := (preferred_date+preferred_time) at time zone 'Asia/Kolkata';
  if preferred_instant < now()+make_interval(mins=>settings.minimum_notice_minutes)
    or preferred_date > (now() at time zone 'Asia/Kolkata')::date+settings.advance_days
    or extract(isodow from preferred_date)::smallint <> all(settings.working_days)
    or preferred_time < settings.opens_at or preferred_time >= settings.closes_at
  then raise exception 'Requested time falls outside the visit booking window'; end if;

  -- Lock the properties in a consistent order while obtaining the current quote.
  perform id from public.properties where id=any(itinerary)
    and status='published' and deleted_at is null order by id for share;
  get diagnostics count_stops=row_count;
  if count_stops <> cardinality(itinerary) then raise exception 'One or more listings are unavailable'; end if;

  select count(*) filter (where d.property_id is null), max(d.distance_km),
    coalesce(bool_or(d.distance_km>30 and d.quoted_fee_paise is null),false)
  into missing,furthest,has_custom
  from unnest(itinerary) as p(id)
  left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null;
  state := case when missing>0 then 'unverified' when has_custom then 'custom_quote' else 'priced' end;
  if state='priced' then
    select max((public.property_visit_quote(p.id)->>'fee_paise')::integer) into fee
    from unnest(itinerary) as p(id)
    join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
    where d.distance_km=furthest;
  end if;

  insert into public.site_visits(property_id,name,phone,email,requested_date,requested_time,message)
  values(itinerary[1],customer.full_name,customer.phone,customer.email,
    preferred_date,preferred_time::text,left(coalesce(remarks,''),1000))
  returning id into visit;
  select id into strict appointment from public.appointments where visit_id=visit and buyer=auth.uid();
  insert into public.managed_visit_requests(appointment_id,buyer_id,request_key,property_ids,quoted_fee_paise,quote_status)
  values(appointment,auth.uid(),request_key,itinerary,fee,state);

  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,locality,distance_km,quoted_fee_paise)
  select appointment,p.id,i.position,p.ref_code,p.title,p.locality,d.distance_km,
    (public.property_visit_quote(p.id)->>'fee_paise')::integer
  from unnest(itinerary) with ordinality as i(property_id,position)
  join public.properties p on p.id=i.property_id
  left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null;
  return appointment;
end;
$$;
revoke execute on function public.request_managed_visit(uuid[],date,time,uuid,text) from public, anon;
grant execute on function public.request_managed_visit(uuid[],date,time,uuid,text) to authenticated;

-- The old scheduler cannot confirm a managed booking before the acceptance and
-- payment workflows are installed. Existing legacy appointments keep their behaviour.
create function public.guard_managed_visit_scheduling() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status='scheduled' and old.status is distinct from new.status and
    exists(select 1 from public.managed_visit_requests where appointment_id=new.id)
  then raise exception 'Managed booking acceptance is required before scheduling'; end if;
  return new;
end;
$$;
revoke execute on function public.guard_managed_visit_scheduling() from public, anon, authenticated;
create trigger guard_managed_visit_scheduling before update of status on public.appointments
for each row execute function public.guard_managed_visit_scheduling();

commit;
