begin;

create function public.review_managed_visit_quote(appointment uuid, override_paise integer, reason text)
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
revoke execute on function public.review_managed_visit_quote(uuid,integer,text) from public,anon;
grant execute on function public.review_managed_visit_quote(uuid,integer,text) to authenticated;

commit;
