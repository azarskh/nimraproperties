begin;

alter table public.visit_operations_settings
  alter column fee_through_10 set default 15000,
  alter column fee_through_15 set default 20000,
  alter column fee_through_20 set default 25000,
  alter column fee_through_25 set default 30000,
  alter column fee_through_30 set default 35000;

-- Replace the original default schedule only. Preserve customized bands and existing quotes.
update public.visit_operations_settings set
  fee_through_10=15000, fee_through_15=20000, fee_through_20=25000,
  fee_through_25=30000, fee_through_30=35000
where (fee_through_10,fee_through_15,fee_through_20,fee_through_25,fee_through_30)
    = (0,15000,25000,35000,45000);

create or replace function public.property_visit_quote(property uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'status',case when d.property_id is null then 'unverified'
      when d.quoted_fee_paise is null and d.distance_km>30 then 'custom_quote' else 'priced' end,
    'fee_paise',case when d.distance_km<=5 then 0 else coalesce(d.quoted_fee_paise,case
      when d.distance_km<=10 then s.fee_through_10
      when d.distance_km<=15 then s.fee_through_15
      when d.distance_km<=20 then s.fee_through_20
      when d.distance_km<=25 then s.fee_through_25
      when d.distance_km<=30 then s.fee_through_30 end) end
  )
  from public.properties p cross join public.visit_operations_settings s
  left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
  where p.id=property and p.status='published' and p.deleted_at is null and s.id=1;
$$;

create function public.property_visit_quotes(properties uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(listing, quote),'{}'::jsonb)
  from (select distinct listing from unnest(properties) as ids(listing) limit 100) requested
  cross join lateral public.property_visit_quote(listing) quote
  where quote is not null;
$$;
revoke execute on function public.property_visit_quotes(uuid[]) from public;
grant execute on function public.property_visit_quotes(uuid[]) to anon,authenticated;

create or replace function public.review_managed_visit_quote(appointment uuid, override_paise integer, reason text)
returns integer language plpgsql security definer set search_path='' as $$
declare
  booking public.appointments;
  request public.managed_visit_requests;
  active_distance_count integer;
  furthest numeric;
  resolved_fee integer;
  settled_fee integer;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if coalesce(length(trim(reason)),0) not between 5 and 1000 or override_paise<0
  then raise exception 'Record why the quote was reviewed';end if;
  select * into strict booking from public.appointments where id=appointment for update;
  select * into strict request from public.managed_visit_requests where appointment_id=appointment for update;
  if booking.status not in ('requested','reschedule_requested')
    or exists(select 1 from public.managed_visit_acceptances a where a.appointment_id=appointment)
  then raise exception 'The agreed booking price cannot be changed';end if;
  perform id from public.properties where id=any(request.property_ids)
    and status='published' and deleted_at is null order by id for share;
  get diagnostics active_distance_count=row_count;
  if active_distance_count<>cardinality(request.property_ids)
  then raise exception 'An itinerary property is no longer available';end if;
  select count(*),max(d.distance_km) into active_distance_count,furthest
    from public.verified_property_distances d
    where d.property_id=any(request.property_ids) and d.invalidated_at is null;
  if active_distance_count<>cardinality(request.property_ids)
  then raise exception 'Verify the distance for every property before confirming a quote';end if;
  select max((public.property_visit_quote(d.property_id)->>'fee_paise')::integer) into resolved_fee
    from public.verified_property_distances d where d.property_id=any(request.property_ids)
      and d.distance_km=furthest and d.invalidated_at is null;
  if furthest<=5 and override_paise>0 then raise exception 'Visits within 5 km are free';end if;
  settled_fee:=coalesce(override_paise,resolved_fee);
  if settled_fee is null then raise exception 'Enter a custom quote for the farthest property';end if;

  update public.managed_visit_requests set quoted_fee_paise=settled_fee,quote_status='priced'
    where appointment_id=appointment;
  update public.managed_visit_stops st
    set distance_km=d.distance_km,quoted_fee_paise=(public.property_visit_quote(d.property_id)->>'fee_paise')::integer
    from public.verified_property_distances d
    where st.appointment_id=appointment and d.property_id=st.property_id and d.invalidated_at is null;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','visit_quote_reviewed',jsonb_build_object(
      'previous_fee_paise',request.quoted_fee_paise,'fee_paise',settled_fee,
      'distance_km',furthest,'override',override_paise is not null,'reason',trim(reason)));
  return settled_fee;
end;
$$;

commit;
