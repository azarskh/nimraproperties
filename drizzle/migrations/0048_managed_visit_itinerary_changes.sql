begin;

create table public.managed_visit_itinerary_changes (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.managed_visit_requests(appointment_id),
  appointment_version uuid not null,
  prior_slots jsonb not null,
  revised_properties uuid[] not null check(cardinality(revised_properties) between 1 and 3),
  revised_snapshot jsonb not null,
  revised_fee_paise integer not null check(revised_fee_paise>=0),
  previous_fee_paise integer,
  reason text not null check(length(trim(reason)) between 5 and 1000),
  offered_by uuid not null references auth.users(id),
  offered_at timestamptz not null default now(),
  replaced_at timestamptz,
  accepted_by uuid references public.buyer_profiles(user_id),
  accepted_at timestamptz
);
create unique index managed_one_outstanding_itinerary
  on public.managed_visit_itinerary_changes(appointment_id) where replaced_at is null and accepted_at is null;
alter table public.managed_visit_itinerary_changes enable row level security;
revoke all on public.managed_visit_itinerary_changes from public,anon,authenticated;

create function public.offer_managed_visit_itinerary_change(
  appointment uuid, appointment_version uuid, references_text text, reason text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  a public.appointments;
  booking public.managed_visit_requests;
  refs text[];
  ids uuid[];
  priced_stops integer;
  price integer;
  quote_snapshot jsonb;
  offer uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  refs:=regexp_split_to_array(upper(trim(coalesce(references_text,''))),'[[:space:],]+');
  if cardinality(refs) not between 1 and 3 or array_position(refs,'') is not null
    or cardinality(refs)<>(select count(distinct ref) from unnest(refs) as t(ref))
    or coalesce(length(trim(reason)),0) not between 5 and 1000
  then raise exception 'Choose one to three distinct property references and record the practical route';end if;
  select * into strict a from public.appointments where id=appointment and version=appointment_version for update;
  select * into strict booking from public.managed_visit_requests where appointment_id=appointment for update;
  if a.status not in ('requested','reschedule_requested') and not (a.status='cancelled' and exists(
    select 1 from public.managed_visit_outcomes o where o.appointment_id=appointment and o.policy_outcome='refund_or_alternative'
  )) then raise exception 'Request rescheduling before offering a revised itinerary';end if;

  with stops as (
    select p.id,p.ref_code,p.title,p.locality,d.distance_km,order_number,
      (public.property_visit_quote(p.id)->>'fee_paise')::integer as individual_fee
    from unnest(refs) with ordinality as ref(code,order_number)
    join public.properties p on p.ref_code=ref.code and p.status='published' and p.deleted_at is null
    join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
  )
  select count(*),array_agg(id order by order_number),
    (array_agg(individual_fee order by distance_km desc,individual_fee desc nulls first))[1],
    jsonb_agg(jsonb_build_object('id',id,'reference',ref_code,'title',title,'locality',locality,
      'distance',distance_km,'individual_fee',individual_fee) order by order_number)
    into priced_stops,ids,price,quote_snapshot from stops;
  if priced_stops<>cardinality(refs) or price is null
  then raise exception 'Verify availability and pricing for every replacement property';end if;
  if ids=booking.property_ids then raise exception 'Choose a different itinerary';end if;
  if exists(select 1 from public.managed_visit_payments p where p.appointment_id=appointment
    and (p.state in ('pending_verification','late_review') or (p.state='verified' and p.amount_paise<>price)))
  then raise exception 'Resolve the previous payment or offer a replacement with the same charge';end if;

  update public.managed_visit_itinerary_changes set replaced_at=now()
    where appointment_id=appointment and replaced_at is null and accepted_at is null;
  insert into public.managed_visit_itinerary_changes(
    appointment_id,appointment_version,prior_slots,revised_properties,revised_snapshot,
    revised_fee_paise,previous_fee_paise,reason,offered_by
  ) values(
    appointment,a.version,
    (select jsonb_agg(to_jsonb(st) order by st.position) from public.managed_visit_stops st where st.appointment_id=appointment),
    ids,quote_snapshot,price,booking.quoted_fee_paise,trim(reason),auth.uid()
  ) returning id into offer;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','managed_itinerary_offered',jsonb_build_object('offer',offer,'fee_paise',price));
  return offer;
end;
$$;

create function public.current_managed_visit_itinerary_change(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('offer',c.id,'properties',c.revised_snapshot,'before_paise',c.previous_fee_paise,
    'charge_paise',c.revised_fee_paise,'note',c.reason)
  from public.managed_visit_itinerary_changes c
  join public.appointments a on a.id=c.appointment_id and a.version=c.appointment_version
  join public.managed_visit_requests r on r.appointment_id=a.id
  where c.appointment_id=appointment and c.accepted_at is null and c.replaced_at is null and
    (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()));
$$;

create function public.accept_managed_visit_itinerary_change(offer uuid, fee_paise integer)
returns void language plpgsql security definer set search_path='' as $$
declare
  change public.managed_visit_itinerary_changes;
  a public.appointments;
  anchor public.properties;
  visible_count integer;
  previous uuid[];
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker account required';end if;
  select c.* into strict change from public.managed_visit_itinerary_changes c
    join public.managed_visit_requests r on r.appointment_id=c.appointment_id and r.buyer_id=auth.uid()
    where c.id=offer;
  select * into strict a from public.appointments where id=change.appointment_id for update;
  select * into strict change from public.managed_visit_itinerary_changes where id=offer for update;
  if change.accepted_at is not null and change.accepted_by=auth.uid() and fee_paise=change.revised_fee_paise then return;end if;
  if change.replaced_at is not null or change.appointment_version is distinct from a.version
    or fee_paise is distinct from change.revised_fee_paise
  then raise exception 'Review the latest tour and charge';end if;
  perform id from public.properties where id=any(change.revised_properties)
    and status='published' and deleted_at is null order by id for share;
  get diagnostics visible_count=row_count;
  if visible_count<>cardinality(change.revised_properties) then raise exception 'A proposed property is no longer available';end if;
  if exists(select 1 from public.managed_visit_payments p where p.appointment_id=a.id
    and (p.state in ('pending_verification','late_review') or (p.state='verified' and p.amount_paise<>fee_paise)))
  then raise exception 'Resolve the previous payment before accepting this itinerary';end if;
  select * into strict anchor from public.properties where id=change.revised_properties[1];
  select property_ids into previous from public.managed_visit_requests where appointment_id=a.id;
  if a.status='cancelled' then
    -- Rebooking validates the recorded cancellation, refund and ownership under
    -- the same appointment lock. Make the authorised route available to it first.
    update public.managed_visit_itinerary_changes set accepted_by=auth.uid(),accepted_at=now() where id=offer;
  end if;
  update public.managed_visit_requests set property_ids=change.revised_properties,
    quoted_fee_paise=change.revised_fee_paise,quote_status='priced',
    grouping_reviewed_at=now(),grouping_reviewed_by=change.offered_by,grouping_reason=change.reason
    where appointment_id=a.id;
  delete from public.managed_visit_stops where appointment_id=a.id;
  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,locality,distance_km,quoted_fee_paise)
    select a.id,(snapshot->>'id')::uuid,position,snapshot->>'reference',snapshot->>'title',snapshot->>'locality',
      (snapshot->>'distance')::numeric,(snapshot->>'individual_fee')::integer
    from jsonb_array_elements(change.revised_snapshot) with ordinality as x(snapshot,position);
  if a.status='cancelled' then
    perform public.request_managed_visit_rebooking(a.id,a.version);
  end if;
  update public.appointments set property_id=anchor.id,seller=anchor.seller_user_id,
    seller_confirmation=null,buyer_confirmation=null,version=gen_random_uuid() where id=a.id;
  update public.site_visits set property_id=anchor.id where id=a.visit_id;
  update public.managed_visit_itinerary_changes set accepted_by=auth.uid(),accepted_at=now() where id=offer;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'buyer','managed_itinerary_accepted',
      jsonb_build_object('offer',offer,'prior_properties',previous,'fee_paise',fee_paise));
end;
$$;

revoke execute on function public.offer_managed_visit_itinerary_change(uuid,uuid,text,text),
  public.current_managed_visit_itinerary_change(uuid),public.accept_managed_visit_itinerary_change(uuid,integer) from public,anon;
grant execute on function public.offer_managed_visit_itinerary_change(uuid,uuid,text,text),
  public.current_managed_visit_itinerary_change(uuid),public.accept_managed_visit_itinerary_change(uuid,integer) to authenticated;

alter table public.managed_visit_rebookings drop constraint managed_visit_rebookings_policy_check;
alter table public.managed_visit_rebookings add constraint managed_visit_rebookings_policy_check
  check(policy in ('refund_or_reschedule','complimentary_reschedule','refund_or_alternative'));

create or replace function public.request_managed_visit_rebooking(appointment uuid, appointment_version uuid)
returns void language plpgsql security definer set search_path='' as $$
declare booking public.appointments; outcome public.managed_visit_outcomes;
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker account required';end if;
  select * into strict booking from public.appointments a where a.id=appointment and a.buyer=auth.uid()
    and a.version=appointment_version and a.status='cancelled' for update;
  select * into strict outcome from public.managed_visit_outcomes o where o.appointment_id=appointment for update;
  if outcome.cancelled_at is null or (outcome.policy_outcome not in ('refund_or_reschedule','complimentary_reschedule')
      and not (outcome.policy_outcome='refund_or_alternative' and exists(
        select 1 from public.managed_visit_itinerary_changes c where c.appointment_id=appointment
          and c.appointment_version=request_managed_visit_rebooking.appointment_version and c.accepted_by=auth.uid() and c.accepted_at is not null)))
    or exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=appointment and (p.status<>'published' or p.deleted_at is not null))
  then raise exception 'This booking needs manual assistance to rebook';end if;

  perform f.payment_acceptance_id from public.managed_visit_refunds f
    join public.managed_visit_payments p on p.acceptance_id=f.payment_acceptance_id
    where p.appointment_id=appointment order by f.payment_acceptance_id for update of f;
  if exists(select 1 from public.managed_visit_refunds f join public.managed_visit_payments p
    on p.acceptance_id=f.payment_acceptance_id where p.appointment_id=appointment and f.status='completed')
    or exists(select 1 from public.managed_visit_payments p where p.appointment_id=appointment
      and p.state in ('late_review','pending_verification'))
  then raise exception 'Nimra must resolve the existing payment before rebooking';end if;

  insert into public.managed_visit_rebookings(
    appointment_id,choice_by,cancelled_at,policy,prior_slot,prior_travel_started)
    values(appointment,auth.uid(),outcome.cancelled_at,outcome.policy_outcome,outcome.prior_slot,outcome.travel_started_at);
  update public.managed_visit_refunds f set status='carried_forward'
    where f.status='pending' and exists(select 1 from public.managed_visit_payments p
      where p.acceptance_id=f.payment_acceptance_id and p.appointment_id=appointment);
  update public.managed_visit_outcomes set travel_started_at=null,travel_recorded_by=null,cancelled_at=null,
    cancelled_by=null,cancellation_source=null,cancellation_reason=null,policy_outcome=null
    where appointment_id=appointment;
  update public.appointments set status='reschedule_requested',slot=null,retained_slot=null,
    original_slot=coalesce(original_slot,booking.slot),cancelled_by=null,cancelled_at=null,cancellation_reason=null,
    buyer_confirmation=null,seller_confirmation=null,version=gen_random_uuid() where id=appointment;
  update public.site_visits set status='rescheduled',confirmed_date=null,confirmed_time=null where id=booking.visit_id;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'buyer','reschedule',jsonb_build_object(
      'policy',outcome.policy_outcome,'previous_cancellation',outcome.cancelled_at,'original_slot',outcome.prior_slot));
end;
$$;

commit;
