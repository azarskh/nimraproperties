begin;

create table public.managed_visit_payment_transfers (
  acceptance_id uuid primary key references public.managed_visit_acceptances(id),
  payment_acceptance_id uuid not null references public.managed_visit_payments(acceptance_id),
  transferred_at timestamptz not null default now(),
  check(acceptance_id<>payment_acceptance_id)
);
alter table public.managed_visit_payment_transfers enable row level security;
revoke all on public.managed_visit_payment_transfers from public,anon,authenticated;


create or replace function public.hold_managed_visit_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings; due_at timestamptz; duration integer; prior public.managed_visit_payments;
begin
  if new.fee_paise=0 then return new;end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  select p.* into prior from public.managed_visit_payments p
    where p.appointment_id=new.appointment_id and p.state='verified'
      and not exists(select 1 from public.managed_visit_refunds f where f.payment_acceptance_id=p.acceptance_id)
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
      and not exists(select 1 from public.managed_visit_refunds r where r.payment_acceptance_id=p.acceptance_id)
  );
$$;

create or replace function public.managed_visit_payment_status(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'acceptance_id',p.acceptance_id,'amount_paise',p.amount_paise,'deadline',p.deadline,
    'state',case when p.state='awaiting_payment' and p.deadline<=now() then 'expired'
      when p.state='awaiting_payment' and a.invalidated_at is not null then 'superseded' else p.state end,
    'upi_id',case when p.state='awaiting_payment' and p.deadline>now() and a.invalidated_at is null then p.upi_id end,
    'payee_name',p.payee_name,'qr_object',case when p.deadline>now() and a.invalidated_at is null then p.qr_object end,
    'instructions',case when p.deadline>now() and a.invalidated_at is null then p.instructions end,
    'submitted_reference',p.submitted_reference,'booking_reference',v.ref_code,'verified_at',p.verified_at
  )
  from public.managed_visit_acceptances a
  left join public.managed_visit_payment_transfers t on t.acceptance_id=a.id
  join public.managed_visit_payments p on p.acceptance_id=coalesce(t.payment_acceptance_id,a.id)
  join public.appointments ap on ap.id=p.appointment_id
  left join public.site_visits v on v.id=ap.visit_id
  where p.appointment_id=appointment and
    (public.is_admin() or (public.customer_kind()='buyer' and a.buyer_id=auth.uid()))
  order by a.accepted_at desc,a.id desc limit 1;
$$;

commit;
