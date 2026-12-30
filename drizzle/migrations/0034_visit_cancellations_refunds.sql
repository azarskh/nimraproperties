begin;

create table public.managed_visit_outcomes (
  appointment_id uuid primary key references public.managed_visit_requests(appointment_id),
  travel_started_at timestamptz,
  travel_recorded_by uuid references auth.users(id),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users(id),
  cancellation_source text check (cancellation_source in ('nimra','owner','seeker','unavailable','no_show')),
  cancellation_reason text,
  policy_outcome text check (policy_outcome in ('refund_or_reschedule','refund_or_alternative','complimentary_reschedule','no_refund')),
  prior_slot tstzrange
);
create table public.managed_visit_refunds (
  payment_acceptance_id uuid primary key references public.managed_visit_payments(acceptance_id),
  amount_paise integer not null check (amount_paise>0),
  reason text not null,
  status text not null default 'pending' check (status in ('pending','completed')),
  requested_at timestamptz not null default now(),
  transaction_reference text unique,
  completed_at timestamptz,
  completed_by uuid references auth.users(id),
  completion_note text,
  check ((status='completed')=(transaction_reference is not null and completed_by is not null and completed_at is not null))
);
alter table public.managed_visit_outcomes enable row level security;
alter table public.managed_visit_refunds enable row level security;
revoke all on public.managed_visit_outcomes,public.managed_visit_refunds from public,anon,authenticated;

create function public.mark_managed_visit_travel(appointment uuid, appointment_version uuid) returns void
language plpgsql security definer set search_path='' as $$
declare booking public.appointments;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select * into strict booking from public.appointments a where a.id=appointment
    and a.version=appointment_version and a.status='scheduled' for update;
  if lower(booking.slot)<now()-interval '1 hour' or lower(booking.slot)>now()+interval '2 hours'
  then raise exception 'Travel can be recorded only near the scheduled time';end if;
  insert into public.managed_visit_outcomes(appointment_id,travel_started_at,travel_recorded_by)
    values(appointment,now(),auth.uid())
    on conflict(appointment_id) do update set travel_started_at=now(),travel_recorded_by=auth.uid()
      where managed_visit_outcomes.travel_started_at is null;
  if found then
    insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
      values(appointment,auth.uid(),'admin','managed_visit_travel_started');
  end if;
end;
$$;

create function public.classify_managed_visit_cancellation() returns trigger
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
      on conflict do nothing;
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(new.id,cancelled_by,coalesce(public.customer_kind(),'system'),'managed_visit_cancellation_policy',
      jsonb_build_object('source',source,'outcome',decision));
  return new;
end;
$$;
revoke execute on function public.classify_managed_visit_cancellation() from public,anon,authenticated;
create trigger classify_managed_visit_cancellation after update of status on public.appointments
for each row execute function public.classify_managed_visit_cancellation();

-- Secondary stops do not own the appointment row, so the original property
-- lifecycle trigger does not handle them. Cancel the outing safely until an
-- alternative itinerary can be agreed with the Seeker.
create function public.resolve_unavailable_tour_stop() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.status='published' and (new.status<>'published' or new.deleted_at is not null) then
    with changed as (
      update public.appointments a set status='cancelled',retained_slot=null,cancelled_at=now(),
        cancelled_by=auth.uid(),cancellation_reason='Property no longer available',version=gen_random_uuid()
      where a.property_id is distinct from new.id
        and a.status in ('requested','proposed','awaiting_confirmation','reschedule_requested','scheduled')
        and exists(select 1 from public.managed_visit_stops st where st.appointment_id=a.id and st.property_id=new.id)
      returning a.id,a.visit_id
    ), history as (
      insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
        select id,auth.uid(),case when public.is_admin() then 'admin' else 'seller' end,
          'cancel',jsonb_build_object('reason','Property no longer available','reference',new.ref_code) from changed
    )
    update public.site_visits set status='cancelled',confirmed_date=null,confirmed_time=null
      where id in (select visit_id from changed);
  end if;
  return new;
end;
$$;
revoke execute on function public.resolve_unavailable_tour_stop() from public,anon,authenticated;
create trigger resolve_unavailable_tour_stop after update of status,deleted_at on public.properties
for each row execute function public.resolve_unavailable_tour_stop();

create function public.complete_managed_visit_refund(acceptance uuid, reference text, note text) returns void
language plpgsql security definer set search_path='' as $$
declare ref text:=upper(trim(reference)); visit uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$' or coalesce(length(trim(note)),0) not between 5 and 1000
  then raise exception 'Record the actual refund reference and verification note';end if;
  update public.managed_visit_refunds set status='completed',completed_by=auth.uid(),
    completed_at=now(),transaction_reference=ref,completion_note=trim(note)
    where payment_acceptance_id=acceptance and status='pending';
  if not found then raise exception 'No pending refund';end if;
  select appointment_id into strict visit from public.managed_visit_payments where acceptance_id=acceptance;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(visit,auth.uid(),'admin','managed_visit_refund_completed');
end;
$$;

create function public.managed_visit_cancellation_status(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'travel_started_at',o.travel_started_at,'cancelled_at',o.cancelled_at,'outcome',o.policy_outcome,
    'refunds',coalesce((select jsonb_agg(jsonb_build_object(
      'acceptance',f.payment_acceptance_id,'amount_paise',f.amount_paise,'status',f.status,
      'completed_at',f.completed_at))
      from public.managed_visit_refunds f join public.managed_visit_payments p
        on p.acceptance_id=f.payment_acceptance_id where p.appointment_id=r.appointment_id),'[]'::jsonb))
  from public.managed_visit_requests r
  left join public.managed_visit_outcomes o on o.appointment_id=r.appointment_id
  where r.appointment_id=appointment
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()));
$$;
revoke execute on function public.mark_managed_visit_travel(uuid,uuid),
  public.complete_managed_visit_refund(uuid,text,text),public.managed_visit_cancellation_status(uuid) from public,anon;
grant execute on function public.mark_managed_visit_travel(uuid,uuid),
  public.complete_managed_visit_refund(uuid,text,text),public.managed_visit_cancellation_status(uuid) to authenticated;

create function public.register_late_managed_visit_refund() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.state='late_review' and old.state is distinct from new.state then
    insert into public.managed_visit_refunds(payment_acceptance_id,amount_paise,reason)
    select new.acceptance_id,new.amount_paise,'late_payment_after_cancellation'
    from public.managed_visit_outcomes o where o.appointment_id=new.appointment_id
      and o.policy_outcome in ('refund_or_reschedule','refund_or_alternative')
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function public.register_late_managed_visit_refund() from public,anon,authenticated;
create trigger register_late_managed_visit_refund after update of state on public.managed_visit_payments
for each row execute function public.register_late_managed_visit_refund();

commit;
