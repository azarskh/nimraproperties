begin;

create table public.owner_photoshoot_charges (
  appointment_id uuid primary key references public.appointments(id),
  shoot_id uuid not null unique references public.photo_shoots(id),
  version uuid not null default gen_random_uuid(),
  base_paise integer not null check(base_paise>0),
  travel_paise integer not null default 0 check(travel_paise>=0),
  offered_by uuid references auth.users(id),
  offered_at timestamptz,
  accepted_at timestamptz,
  quoted_note text,
  upi_id text,
  payee_name text,
  qr_object text,
  deadline timestamptz,
  transaction_reference text unique,
  submitted_at timestamptz,
  state text not null default 'draft' check(state in ('draft','offered','awaiting_payment','pending_verification','verified','late_review','rejected')),
  verified_at timestamptz,
  verified_by uuid references auth.users(id),
  verified_payment_id uuid references public.payments(id)
);
alter table public.owner_photoshoot_charges enable row level security;
revoke all on public.owner_photoshoot_charges from public,anon,authenticated;

create function public.prepare_owner_photoshoot_charge() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.owner_photoshoot_charges(appointment_id,shoot_id,base_paise)
    select new.id,new.shoot_id,round(s.charge*100)::integer from public.photo_shoots s where id=new.shoot_id and s.charge>0;
  return new;
end;
$$;
revoke execute on function public.prepare_owner_photoshoot_charge() from public,anon,authenticated;
create trigger prepare_owner_photoshoot_charge after insert on public.appointments
  for each row when (new.kind='shoot' and new.shoot_id is not null) execute function public.prepare_owner_photoshoot_charge();

create function public.guard_owner_photoshoot_charge() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='scheduled' and old.status is distinct from new.status and exists(
    select 1 from public.owner_photoshoot_charges c where c.appointment_id=new.id and c.state<>'verified'
  ) then raise exception 'Verify the photoshoot payment before scheduling';end if;
  return new;
end;
$$;
revoke execute on function public.guard_owner_photoshoot_charge() from public,anon,authenticated;
create trigger guard_owner_photoshoot_charge before update of status on public.appointments
  for each row when (new.kind='shoot') execute function public.guard_owner_photoshoot_charge();

create function public.offer_owner_photoshoot_charge(appointment uuid, travel integer, note text) returns void
language plpgsql security definer set search_path='' as $$
declare booking public.appointments;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if travel is null or travel not between 0 and 20000000 or coalesce(length(trim(note)),0)>1000
  then raise exception 'Check the travel fee and payment instructions';end if;
  select * into strict booking from public.appointments where id=appointment and kind='shoot' for update;
  if booking.status not in ('requested','proposed','awaiting_confirmation','reschedule_requested')
  then raise exception 'This photoshoot can no longer be quoted';end if;
  update public.owner_photoshoot_charges set travel_paise=travel,quoted_note=nullif(trim(note),''),
    offered_at=now(),offered_by=auth.uid(),state='offered',version=gen_random_uuid()
    where appointment_id=appointment and state in ('draft','offered','rejected');
  if not found then raise exception 'The Owner already accepted this quote';end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(appointment,auth.uid(),'admin','photoshoot_quote_offered');
end;
$$;

create function public.accept_owner_photoshoot_charge(appointment uuid, quote_version uuid) returns void
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings; booking public.appointments; due_at timestamptz;
begin
  if public.customer_kind() is distinct from 'seller' then raise exception 'Owner account required';end if;
  select * into strict booking from public.appointments where id=appointment and seller=auth.uid() for update;
  if booking.status not in ('proposed','awaiting_confirmation') or lower(booking.slot)<=now() or booking.slot is null
  then raise exception 'Wait for a current photoshoot schedule proposal';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  if coalesce(cfg.upi_id,'') !~ '^[A-Za-z0-9._-]{2,128}@[A-Za-z0-9.-]{2,64}$' or coalesce(length(trim(cfg.upi_display_name)),0)<2
  then raise exception 'Photoshoot payment details are not configured';end if;
  due_at:=least(now()+interval '2 hours',lower(booking.slot));
  update public.owner_photoshoot_charges set accepted_at=now(),state='awaiting_payment',deadline=due_at,
    upi_id=cfg.upi_id,payee_name=cfg.upi_display_name,qr_object=cfg.upi_qr_object
    where appointment_id=appointment and version=quote_version and state='offered';
  if not found then raise exception 'Review the latest photoshoot quote';end if;
  perform public.release_expired_operational_holds();
  insert into public.operational_calendar_reservations(appointment_id,provisional_slot,provisional_until)
    values(appointment,public.operational_calendar_range(booking.slot,cfg.travel_buffer_minutes),due_at)
    on conflict(appointment_id) do update
      set provisional_slot=excluded.provisional_slot,provisional_until=excluded.provisional_until;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(appointment,auth.uid(),'seller','photoshoot_quote_accepted');
end;
$$;

create function public.submit_owner_photoshoot_payment(appointment uuid, reference text) returns void
language plpgsql security definer set search_path='' as $$
declare ref text:=upper(trim(reference)); booking public.appointments; due_at timestamptz;
begin
  if public.customer_kind() is distinct from 'seller' or coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$'
  then raise exception 'Enter a valid Owner transaction reference';end if;
  select * into strict booking from public.appointments where id=appointment and seller=auth.uid() for update;
  update public.owner_photoshoot_charges set transaction_reference=ref,submitted_at=now(),state='pending_verification'
    where appointment_id=appointment and state='awaiting_payment' returning deadline into due_at;
  if not found then raise exception 'Photoshoot payment is unavailable or already submitted';end if;
  if booking.status in ('proposed','awaiting_confirmation') and due_at>now() and lower(booking.slot)>now() then
    update public.operational_calendar_reservations set provisional_until=lower(booking.slot)
      where appointment_id=appointment and provisional_until>now();
  end if;
  perform public.emit_admin_notification('photoshoot-payment:'||appointment||':'||ref,'photoshoot_payment_submitted',
    'shoot',appointment,'Photoshoot payment awaiting review','Verify the actual receipt before confirming the photoshoot.');
end;
$$;

create function public.review_owner_photoshoot_payment(appointment uuid, received boolean, reference text, note text) returns void
language plpgsql security definer set search_path='' as $$
declare booking public.appointments; charge public.owner_photoshoot_charges; receipt uuid; late boolean;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if received is null or coalesce(length(trim(note)),0) not between 5 and 1000
  then raise exception 'Record the actual receipt verification';end if;
  select * into strict booking from public.appointments where id=appointment and kind='shoot' for update;
  select * into strict charge from public.owner_photoshoot_charges
    where appointment_id=appointment and state='pending_verification' for update;
  if received and upper(trim(reference)) is distinct from charge.transaction_reference
  then raise exception 'Match the submitted transaction reference to the receipt';end if;
  late:=charge.submitted_at>charge.deadline or lower(booking.slot)<=now()
    or booking.status not in ('proposed','awaiting_confirmation')
    or not exists(select 1 from public.operational_calendar_reservations x
      where x.appointment_id=appointment and x.provisional_until>now());
  if received then
    insert into public.payments(purpose,photo_shoot_id,amount,method,status,reference_no,paid_on,notes)
      values('photo_shoot',charge.shoot_id,(charge.base_paise::numeric+charge.travel_paise)/100,
        'nimra_shoot_upi','verified',charge.transaction_reference,(now() at time zone 'Asia/Kolkata')::date,trim(note))
      returning id into receipt;
    update public.photo_shoots set payment_id=receipt,payment_status='paid' where id=charge.shoot_id;
  end if;
  update public.owner_photoshoot_charges set
    state=case when received and late then 'late_review' when received then 'verified' else 'rejected' end,
    verified_at=case when received then now() end,verified_by=case when received then auth.uid() end,
    verified_payment_id=receipt where appointment_id=appointment;
  if not received or late then
    update public.operational_calendar_reservations set provisional_slot='{}'::tstzmultirange,provisional_until=null
      where appointment_id=appointment;
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','photoshoot_payment_reviewed',jsonb_build_object('received',received,'late',late));
end;
$$;

create function public.guard_photoshoot_legacy_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.purpose='photo_shoot' and new.status='verified' and new.method<>'nimra_shoot_upi'
    and exists(select 1 from public.owner_photoshoot_charges where shoot_id=new.photo_shoot_id)
  then raise exception 'Use the managed photoshoot receipt verification';end if;
  return new;
end;
$$;
revoke execute on function public.guard_photoshoot_legacy_receipt() from public,anon,authenticated;
create trigger guard_photoshoot_legacy_receipt before insert or update on public.payments
  for each row execute function public.guard_photoshoot_legacy_receipt();

create function public.owner_photoshoot_checkout(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',c.version,'state',
    case when c.state='awaiting_payment' and c.deadline<=now() then 'expired' else c.state end,
    'base_paise',c.base_paise,'travel_paise',c.travel_paise,'note',c.quoted_note,'deadline',c.deadline,
    'upi_id',case when c.state='awaiting_payment' and c.deadline>now() then c.upi_id end,
    'payee_name',c.payee_name,
    'qr_object',case when c.state='awaiting_payment' and c.deadline>now() then c.qr_object end,
    'reference',c.transaction_reference,'booking_reference',shoot.ref_code)
  from public.owner_photoshoot_charges c join public.appointments a on a.id=c.appointment_id
  join public.photo_shoots shoot on shoot.id=c.shoot_id
  where c.appointment_id=appointment
    and (public.is_admin() or (public.customer_kind()='seller' and a.seller=auth.uid()));
$$;

create or replace function public.can_read_visit_payment_qr(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select public.is_admin() or (
    public.customer_kind()='buyer' and exists(
      select 1 from public.managed_visit_payments p join public.managed_visit_acceptances a on a.id=p.acceptance_id
      where p.qr_object=object_name and p.state='awaiting_payment' and p.deadline>now()
        and a.buyer_id=auth.uid() and a.invalidated_at is null
    )
  ) or (
    public.customer_kind()='seller' and exists(
      select 1 from public.owner_photoshoot_charges c join public.appointments a on a.id=c.appointment_id
      where c.qr_object=object_name and c.state='awaiting_payment' and c.deadline>now()
        and a.seller=auth.uid()
    )
  );
$$;

revoke execute on function public.offer_owner_photoshoot_charge(uuid,integer,text),
  public.accept_owner_photoshoot_charge(uuid,uuid),public.submit_owner_photoshoot_payment(uuid,text),
  public.review_owner_photoshoot_payment(uuid,boolean,text,text),public.owner_photoshoot_checkout(uuid) from public,anon;
grant execute on function public.offer_owner_photoshoot_charge(uuid,integer,text),
  public.accept_owner_photoshoot_charge(uuid,uuid),public.submit_owner_photoshoot_payment(uuid,text),
  public.review_owner_photoshoot_payment(uuid,boolean,text,text),public.owner_photoshoot_checkout(uuid) to authenticated;

create table public.batch1_verified_upi_references (
  reference text primary key,
  source_table text not null check(source_table in ('visit','photoshoot')),
  record_id uuid not null,
  registered_at timestamptz not null default now(),
  unique(source_table,record_id)
);
alter table public.batch1_verified_upi_references enable row level security;
revoke all on public.batch1_verified_upi_references from public,anon,authenticated;

create function public.claim_batch1_upi_reference() returns trigger
language plpgsql security definer set search_path='' as $$
declare ref text; record_id uuid; source text;
begin
  if tg_table_name='managed_visit_payments' then
    if new.method is distinct from 'upi' or new.receipt_reference is null
      or (tg_op='UPDATE' and new.receipt_reference is not distinct from old.receipt_reference)
    then return new;end if;
    ref:=new.receipt_reference;
    record_id:=new.acceptance_id;
    source:='visit';
  else
    if new.method is distinct from 'nimra_shoot_upi' or new.status is distinct from 'verified'
      or new.reference_no is null
      or (tg_op='UPDATE' and new.reference_no is not distinct from old.reference_no and old.status='verified')
    then return new;end if;
    ref:=upper(trim(new.reference_no));
    record_id:=new.id;
    source:='photoshoot';
  end if;
  if exists(select 1 from public.payments p where p.status='verified' and p.method='upi'
    and upper(trim(p.reference_no))=ref) then raise exception 'UPI reference already recorded';end if;
  insert into public.batch1_verified_upi_references(reference,source_table,record_id)
    values(ref,source,record_id);
  return new;
end;
$$;
revoke execute on function public.claim_batch1_upi_reference() from public,anon,authenticated;
create trigger claim_batch1_visit_upi_reference before insert or update of receipt_reference
  on public.managed_visit_payments for each row execute function public.claim_batch1_upi_reference();
create trigger claim_batch1_photoshoot_upi_reference before insert or update of status,reference_no
  on public.payments for each row execute function public.claim_batch1_upi_reference();

commit;
