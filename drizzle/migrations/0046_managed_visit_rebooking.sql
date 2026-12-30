begin;

alter table public.managed_visit_refunds drop constraint managed_visit_refunds_status_check;
alter table public.managed_visit_refunds add constraint managed_visit_refunds_status_check
  check(status in ('pending','completed','carried_forward'));

create table public.managed_visit_rebookings (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.managed_visit_requests(appointment_id),
  choice_by uuid not null references public.buyer_profiles(user_id),
  requested_at timestamptz not null default now(),
  cancelled_at timestamptz not null,
  policy text not null check(policy in ('refund_or_reschedule','complimentary_reschedule')),
  prior_slot tstzrange,
  prior_travel_started timestamptz,
  unique(appointment_id,cancelled_at)
);
create unique index managed_visit_single_complimentary_rebooking
  on public.managed_visit_rebookings(appointment_id) where policy='complimentary_reschedule';
alter table public.managed_visit_rebookings enable row level security;
revoke all on public.managed_visit_rebookings from public,anon,authenticated;

create function public.request_managed_visit_rebooking(appointment uuid, appointment_version uuid)
returns void language plpgsql security definer set search_path='' as $$
declare booking public.appointments; outcome public.managed_visit_outcomes;
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker account required';end if;
  select * into strict booking from public.appointments a where a.id=appointment and a.buyer=auth.uid()
    and a.version=appointment_version and a.status='cancelled' for update;
  select * into strict outcome from public.managed_visit_outcomes o where o.appointment_id=appointment for update;
  if outcome.cancelled_at is null or outcome.policy_outcome not in ('refund_or_reschedule','complimentary_reschedule')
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
revoke execute on function public.request_managed_visit_rebooking(uuid,uuid) from public,anon;
grant execute on function public.request_managed_visit_rebooking(uuid,uuid) to authenticated;


create or replace function public.hold_managed_visit_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings; due_at timestamptz; duration integer; prior public.managed_visit_payments;
begin
  if new.fee_paise=0 then return new;end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  select p.* into prior from public.managed_visit_payments p
    where p.appointment_id=new.appointment_id and p.state='verified'
      and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id and f.status<>'carried_forward')
      and not exists(select 1 from public.brokerage_visit_adjustments a where a.payment_acceptance_id=p.acceptance_id)
    order by p.verified_at desc limit 1 for update;
  if found then
    if prior.amount_paise<>new.fee_paise then raise exception 'The replacement quote must match the verified payment';end if;
    perform public.release_expired_operational_holds();
    insert into public.managed_visit_payment_transfers(acceptance_id,payment_acceptance_id)
      values(new.id,prior.acceptance_id);
    insert into public.operational_calendar_reservations(appointment_id,provisional_slot,provisional_until)
      values(new.appointment_id,public.operational_calendar_range(new.proposal_slot,cfg.travel_buffer_minutes),lower(new.proposal_slot))
      on conflict(appointment_id) do update
        set provisional_slot=excluded.provisional_slot,provisional_until=excluded.provisional_until;
    return new;
  end if;

  if coalesce(trim(cfg.upi_id),'') !~ '^[A-Za-z0-9._-]{2,128}@[A-Za-z0-9.-]{2,64}$'
    or coalesce(length(trim(cfg.upi_display_name)),0) not between 2 and 120
  then raise exception 'Visit payment details are not configured';end if;
  if exists(select 1 from public.managed_visit_payments
    where appointment_id=new.appointment_id and state in ('verified','late_review','pending_verification'))
  then raise exception 'Nimra must resolve the earlier payment before accepting another proposal';end if;

  duration:=case when (lower(new.proposal_slot) at time zone 'Asia/Kolkata')::date
    =(now() at time zone 'Asia/Kolkata')::date then cfg.same_day_payment_minutes else 120 end;
  due_at:=least(now()+make_interval(mins=>duration),lower(new.proposal_slot));
  if due_at<=now() then raise exception 'Proposal has expired';end if;

  perform public.release_expired_operational_holds();
  insert into public.managed_visit_payments(acceptance_id,appointment_id,amount_paise,deadline,upi_id,payee_name,qr_object,instructions)
    values(new.id,new.appointment_id,new.fee_paise,due_at,trim(cfg.upi_id),trim(cfg.upi_display_name),
      nullif(trim(cfg.upi_qr_object),''),nullif(trim(cfg.payment_instructions),''));
  insert into public.operational_calendar_reservations(appointment_id,provisional_slot,provisional_until)
    values(new.appointment_id,public.operational_calendar_range(new.proposal_slot,cfg.travel_buffer_minutes),due_at)
    on conflict(appointment_id) do update
      set provisional_slot=excluded.provisional_slot,provisional_until=excluded.provisional_until;
  return new;
end;
$$;

create or replace function public.managed_visit_has_verified_payment(acceptance uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.managed_visit_payments p
    where p.acceptance_id=coalesce(
      (select t.payment_acceptance_id from public.managed_visit_payment_transfers t where t.acceptance_id=acceptance),
      acceptance
    ) and p.state='verified'
      and not exists(select 1 from public.managed_visit_refunds r where r.payment_acceptance_id=p.acceptance_id and r.status<>'carried_forward')
  );
$$;

create or replace function public.classify_managed_visit_cancellation() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  source text;
  decision text;
  travelling boolean;
  prior tstzrange:=coalesce(old.retained_slot,old.slot);
  cancelled_by uuid:=coalesce(new.cancelled_by,auth.uid());
  at_time timestamptz:=coalesce(new.cancelled_at,now());
begin
  if new.status not in ('cancelled','no_show') or new.status=old.status
    or not exists(select 1 from public.managed_visit_requests where appointment_id=new.id)
  then return new;end if;

  source:=case when new.status='no_show' then 'no_show'
    when new.cancellation_reason='Property no longer available'
      and (public.customer_kind() in ('admin','seller') or new.cancelled_by is null) then 'unavailable'
    when public.customer_kind()='buyer' and cancelled_by=new.buyer then 'seeker'
    when public.customer_kind()='seller' then 'owner' else 'nimra' end;
  select exists(select 1 from public.managed_visit_outcomes o where o.appointment_id=new.id
    and o.travel_started_at<=at_time) into travelling;
  decision:=case when source='unavailable' then 'refund_or_alternative'
    when source in ('owner','nimra') then 'refund_or_reschedule'
    when source='no_show' or travelling then 'no_refund'
    when prior is null or lower(prior)>=at_time+interval '12 hours' then 'refund_or_reschedule'
    else 'complimentary_reschedule' end;
  insert into public.managed_visit_outcomes as o (
    appointment_id,cancelled_at,cancelled_by,cancellation_source,cancellation_reason,policy_outcome,prior_slot
  ) values (new.id,at_time,cancelled_by,source,new.cancellation_reason,decision,prior)
  on conflict(appointment_id) do update set cancelled_at=excluded.cancelled_at,
    cancelled_by=excluded.cancelled_by,cancellation_source=excluded.cancellation_source,
    cancellation_reason=excluded.cancellation_reason,policy_outcome=excluded.policy_outcome,prior_slot=excluded.prior_slot
  where o.cancelled_at is null;
  if decision in ('refund_or_reschedule','refund_or_alternative') then
    insert into public.managed_visit_refunds(payment_acceptance_id,amount_paise,reason)
      select p.acceptance_id,p.amount_paise,decision from public.managed_visit_payments p
      where p.appointment_id=new.id and p.state in ('verified','late_review')
      on conflict(payment_acceptance_id) do update set status='pending',reason=excluded.reason,requested_at=now()
      where managed_visit_refunds.status='carried_forward';
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(new.id,cancelled_by,coalesce(public.customer_kind(),'system'),'managed_visit_cancellation_policy',
      jsonb_build_object('source',source,'outcome',decision));
  return new;
end;
$$;

create or replace function public.close_brokerage_settlement(
  property uuid, seeker uuid, kind text, value_paise bigint, base_rent bigint, closed timestamptz,
  accepted_booking uuid, eligible_payments uuid[], notes text
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  listing public.properties;
  agreement public.managed_visit_acceptances;
  selected uuid[]:=coalesce(eligible_payments,'{}'::uuid[]);
  payment public.managed_visit_payments;
  chosen_count integer:=0;
  total bigint:=0;
  owner_fee bigint;
  seeker_fee bigint;
  available bigint;
  adjustment bigint;
  settlement uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if kind is null or kind not in ('rental','resale') or value_paise is null
    or value_paise not between 1 and 100000000000000 or closed is null or closed>now()
    or (kind='rental' and (base_rent is null or base_rent not between 1 and value_paise))
    or (kind='resale' and base_rent is not null)
    or array_position(selected,null) is not null
    or cardinality(selected)<>(select count(distinct x) from unnest(selected) as t(x))
    or coalesce(length(trim(notes)),0) not between 5 and 2000
  then raise exception 'Check settlement amounts, date and search notes';end if;

  select * into strict listing from public.properties where id=property for share;
  if (kind='rental' and listing.purpose not in ('rent','lease')) or
    (kind='resale' and listing.purpose<>'sell')
  then raise exception 'Settlement type does not match the listing';end if;
  select a.* into strict agreement from public.managed_visit_acceptances a
    join public.managed_visit_stops st on st.appointment_id=a.appointment_id
    where a.id=accepted_booking and a.buyer_id=seeker and st.property_id=property
      and a.accepted_at<=closed and a.invalidated_at is null;
  perform p.acceptance_id from public.managed_visit_payments p where p.acceptance_id=any(selected)
    order by p.acceptance_id for update;

  select count(*),coalesce(sum(p.amount_paise),0) into chosen_count,total
    from public.managed_visit_payments p
    join public.appointments a on a.id=p.appointment_id
    join public.managed_visit_acceptances terms on terms.id=p.acceptance_id
    where p.acceptance_id=any(selected) and terms.buyer_id=seeker and p.state='verified'
      and p.verified_at<=closed and a.status='completed'
      and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id and f.status<>'carried_forward')
      and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id);
  if chosen_count<>cardinality(selected) then
    raise exception 'One or more visit payments are unrelated, refunded, unsettled, or already adjusted';
  end if;

  owner_fee:=case when kind='rental' then 0 else round(value_paise::numeric/100)::bigint end;
  seeker_fee:=case when kind='rental' then base_rent else owner_fee end;
  available:=least(total,seeker_fee);
  insert into public.brokerage_settlements(
    property_id,property_reference,owner_contact_id,seeker_id,transaction_kind,
    final_value_paise,base_rent_paise,owner_fee_paise,seeker_fee_paise,adjustment_paise,
    excess_adjustment_paise,closed_at,closed_by,terms_version,accepted_terms,notes
  ) values(
    property,listing.ref_code,listing.seller_contact_id,seeker,kind,value_paise,base_rent,
    owner_fee,seeker_fee,available,greatest(0,total-seeker_fee),closed,auth.uid(),
    agreement.terms_version,agreement.terms_text,trim(notes)
  ) returning id into settlement;
  for payment in select * from public.managed_visit_payments where acceptance_id=any(selected)
    order by verified_at,acceptance_id
  loop
    adjustment:=least(available,payment.amount_paise);
    insert into public.brokerage_visit_adjustments(settlement_id,payment_acceptance_id,eligible_fee_paise,applied_paise)
      values(settlement,payment.acceptance_id,payment.amount_paise,adjustment);
    available:=available-adjustment;
  end loop;
  return settlement;
end;
$$;

create or replace function public.brokerage_settlement_context(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'seeker',r.buyer_id,'acceptance',agreement.id,
    'properties',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'title',p.title,'reference',p.ref_code,'purpose',p.purpose) order by st.position)
      from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=r.appointment_id),'[]'::jsonb),
    'payments',coalesce((
      select jsonb_agg(jsonb_build_object('id',p.acceptance_id,'reference',v.ref_code,
        'amount_paise',p.amount_paise,'verified_at',p.verified_at) order by p.verified_at)
      from public.managed_visit_payments p
      join public.managed_visit_acceptances a on a.id=p.acceptance_id
      join public.appointments ap on ap.id=p.appointment_id
      join public.site_visits v on v.id=ap.visit_id
      where a.buyer_id=r.buyer_id and p.state='verified' and ap.status='completed'
        and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id and f.status<>'carried_forward')
        and not exists(select 1 from public.brokerage_visit_adjustments adj where adj.payment_acceptance_id=p.acceptance_id)
    ),'[]'::jsonb),
    'settlements',coalesce((
      select jsonb_agg(jsonb_build_object('id',s.id,'reference',s.reference,'property_reference',s.property_reference,
        'owner_due',s.owner_fee_paise-(select coalesce(sum(amount_paise),0) from public.brokerage_receipts where settlement_id=s.id and payer='owner'),
        'seeker_due',s.seeker_fee_paise-s.adjustment_paise-(select coalesce(sum(amount_paise),0) from public.brokerage_receipts where settlement_id=s.id and payer='seeker'),
        'adjustment',s.adjustment_paise,'excess',s.excess_adjustment_paise) order by s.closed_at desc)
      from public.brokerage_settlements s
      where s.seeker_id=r.buyer_id and s.property_id=any(r.property_ids)
    ),'[]'::jsonb))
  from public.managed_visit_requests r
  join public.appointments ap on ap.id=r.appointment_id
  join public.managed_visit_acceptances agreement on agreement.appointment_id=r.appointment_id and agreement.invalidated_at is null
  where r.appointment_id=appointment and ap.status='completed' and public.is_admin();
$$;

commit;
