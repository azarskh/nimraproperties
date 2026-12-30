begin;

create table public.managed_visit_payments (
  acceptance_id uuid primary key references public.managed_visit_acceptances(id),
  appointment_id uuid not null references public.managed_visit_requests(appointment_id),
  amount_paise integer not null check (amount_paise>0),
  deadline timestamptz not null,
  upi_id text not null,
  payee_name text not null,
  qr_object text,
  instructions text,
  submitted_reference text unique,
  submitted_at timestamptz,
  receipt_reference text unique,
  method text check (method in ('upi','cash_exception')),
  received_at timestamptz,
  verified_by uuid references auth.users(id),
  verified_at timestamptz,
  state text not null default 'awaiting_payment'
    check (state in ('awaiting_payment','pending_verification','verified','late_review','rejected')),
  decision_note text,
  check ((submitted_reference is null)=(submitted_at is null)),
  check ((verified_at is null)=(verified_by is null)),
  check ((state in ('verified','late_review'))=(verified_at is not null))
);
alter table public.managed_visit_payments enable row level security;
revoke all on public.managed_visit_payments from public,anon,authenticated;

alter table public.visit_operations_settings
  add column same_day_payment_minutes integer not null default 30
  check (same_day_payment_minutes between 5 and 120);

create function public.hold_managed_visit_payment() returns trigger
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings; due_at timestamptz; duration integer;
begin
  if new.fee_paise=0 then return new;end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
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
revoke execute on function public.hold_managed_visit_payment() from public,anon,authenticated;
create trigger hold_managed_visit_payment after insert on public.managed_visit_acceptances
for each row execute function public.hold_managed_visit_payment();

create or replace function public.managed_visit_has_verified_payment(acceptance uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.managed_visit_payments where acceptance_id=acceptance and state='verified');
$$;

create function public.managed_visit_payment_status(appointment uuid) returns jsonb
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
  from public.managed_visit_payments p
  join public.managed_visit_acceptances a on a.id=p.acceptance_id
  join public.appointments ap on ap.id=p.appointment_id
  left join public.site_visits v on v.id=ap.visit_id
  where p.appointment_id=appointment and
    (public.is_admin() or (public.customer_kind()='buyer' and a.buyer_id=auth.uid()))
  order by a.accepted_at desc,a.id desc limit 1;
$$;

create function public.submit_managed_visit_payment(acceptance uuid, reference text) returns void
language plpgsql security definer set search_path='' as $$
declare
  p public.managed_visit_payments;
  a public.managed_visit_acceptances;
  booking public.appointments;
  ref text:=upper(trim(reference));
begin
  if public.customer_kind() is distinct from 'buyer' or coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$'
  then raise exception 'Enter a valid transaction reference as the Seeker';end if;
  select * into strict a from public.managed_visit_acceptances where id=acceptance and buyer_id=auth.uid();
  select * into strict booking from public.appointments where id=a.appointment_id for update;
  select * into strict a from public.managed_visit_acceptances where id=acceptance;
  select * into strict p from public.managed_visit_payments where acceptance_id=acceptance for update;
  if p.state='pending_verification' and p.submitted_reference=ref then return;end if;
  if p.state<>'awaiting_payment' or booking.status not in ('proposed','awaiting_confirmation')
    or a.invalidated_at is not null or a.proposal_slot is distinct from booking.slot or lower(booking.slot)<=now()
  then raise exception 'Payment is no longer available for this proposal';end if;

  update public.managed_visit_payments set submitted_reference=ref,submitted_at=now(),state='pending_verification'
    where acceptance_id=acceptance;
  -- Timely submissions hold the slot for review until the appointment starts.
  -- Late submissions are recorded for review without reacquiring a released slot.
  if p.deadline>now() then
    update public.operational_calendar_reservations set provisional_until=lower(booking.slot)
      where appointment_id=booking.id and provisional_until>now();
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(booking.id,auth.uid(),'buyer','visit_payment_submitted');
  perform public.emit_admin_notification(
    'visit-payment:'||acceptance,'visit_payment_submitted','visit',booking.id,
    'Visit payment awaiting review','Check the actual receipt before confirming the visit.');
end;
$$;

create function public.review_managed_visit_payment(
  acceptance uuid, received boolean, receipt text, received_at timestamptz, note text,
  cash_exception boolean default false
) returns void language plpgsql security definer set search_path='' as $$
declare
  p public.managed_visit_payments; a public.managed_visit_acceptances; booking public.appointments;
  ref text:=upper(trim(receipt));
  unbookable boolean;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if received is null or coalesce(length(trim(note)),0) not between 5 and 1000
  then raise exception 'Record the verification decision and evidence';end if;
  select * into strict a from public.managed_visit_acceptances where id=acceptance;
  select * into strict booking from public.appointments where id=a.appointment_id for update;
  select * into strict a from public.managed_visit_acceptances where id=acceptance;
  select * into strict p from public.managed_visit_payments where acceptance_id=acceptance for update;
  if p.state<>'pending_verification' and not (cash_exception and p.state='awaiting_payment')
  then raise exception 'Payment has already been reviewed or was not submitted';end if;
  if received and (coalesce(ref,'') !~ '^[A-Z0-9]{8,35}$' or received_at is null
    or received_at<a.accepted_at or received_at>now())
  then raise exception 'Enter the received timestamp and actual transaction reference';end if;
  if received and not cash_exception and ref is distinct from p.submitted_reference
  then raise exception 'The receipt must match the submitted UPI transaction reference';end if;
  unbookable:=coalesce(p.submitted_at,now())>p.deadline or received_at>p.deadline
    or a.invalidated_at is not null or a.proposal_slot is distinct from booking.slot
    or booking.status not in ('proposed','awaiting_confirmation') or lower(booking.slot)<=now()
    or not exists(select 1 from public.operational_calendar_reservations r
      where r.appointment_id=booking.id and r.provisional_until>now());
  update public.managed_visit_payments set
    state=case when not received then 'rejected' when unbookable then 'late_review' else 'verified' end,
    receipt_reference=case when received then ref end,
    method=case when received then case when cash_exception then 'cash_exception' else 'upi' end end,
    received_at=case when received then review_managed_visit_payment.received_at end,
    verified_by=case when received then auth.uid() end,
    verified_at=case when received then now() end,decision_note=trim(note)
    where acceptance_id=acceptance;
  if received and not unbookable and booking.seller_confirmation in ('manual','account') then
    perform public.calendar_action(jsonb_build_object('action','schedule','id',booking.id,'version',booking.version));
  elsif not received or unbookable then
    update public.operational_calendar_reservations
      set provisional_slot='{}'::tstzmultirange,provisional_until=null where appointment_id=booking.id;
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(booking.id,auth.uid(),'admin','visit_payment_reviewed',
      jsonb_build_object('result',case when not received then 'rejected' when unbookable then 'late_review' else 'verified' end));
end;
$$;

revoke execute on function public.managed_visit_payment_status(uuid),
  public.submit_managed_visit_payment(uuid,text),
  public.review_managed_visit_payment(uuid,boolean,text,timestamptz,text,boolean) from public,anon;
grant execute on function public.managed_visit_payment_status(uuid),
  public.submit_managed_visit_payment(uuid,text),
  public.review_managed_visit_payment(uuid,boolean,text,timestamptz,text,boolean) to authenticated;

insert into storage.buckets(id,name,public)
values('visit-payment-qr','visit-payment-qr',false);

create function public.can_read_visit_payment_qr(object_name text) returns boolean
language sql stable security definer set search_path='' as $$
  select public.is_admin() or (
    public.customer_kind()='buyer' and exists(
      select 1 from public.managed_visit_payments p
      join public.managed_visit_acceptances a on a.id=p.acceptance_id
      where p.qr_object=object_name and p.state='awaiting_payment' and p.deadline>now()
        and a.buyer_id=auth.uid() and a.invalidated_at is null
    )
  );
$$;
revoke execute on function public.can_read_visit_payment_qr(text) from public,anon;
grant execute on function public.can_read_visit_payment_qr(text) to authenticated;
create policy managed_visit_qr_read on storage.objects for select to authenticated
  using (bucket_id='visit-payment-qr' and public.can_read_visit_payment_qr(name));
create policy managed_visit_qr_upload on storage.objects for insert to authenticated
  with check (bucket_id='visit-payment-qr' and public.is_admin()
    and name ~ '^[a-f0-9-]{36}[.](png|jpg|webp)$');

create function public.visit_checkout_config() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('upi_id',upi_id,'payee_name',upi_display_name,'qr_object',upi_qr_object,
    'instructions',payment_instructions,'terms_version',seeker_terms_version,'terms',seeker_terms,
    'origin_label',origin_label,'origin_maps_url',origin_maps_url)
  from public.visit_operations_settings where id=1 and public.is_admin();
$$;

create function public.save_visit_checkout_config(config jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  code text:=nullif(trim(config->>'upi_id'),'');
  label text:=nullif(trim(config->>'payee_name'),'');
  qr text:=nullif(trim(config->>'qr_object'),'');
  terms_version text:=nullif(trim(config->>'terms_version'),'');
  terms text:=nullif(trim(config->>'terms'),'');
  terms_before text;
  version_before text;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if (code is null)<>(label is null)
    or (code is not null and code !~ '^[A-Za-z0-9._-]{2,128}@[A-Za-z0-9.-]{2,64}$')
    or coalesce(length(label),0)>120
    or coalesce(length(config->>'instructions'),0)>2000
    or (qr is not null and (code is null or not exists(
      select 1 from storage.objects where bucket_id='visit-payment-qr' and name=qr)))
  then raise exception 'Check payment settings and QR file';end if;
  select seeker_terms,seeker_terms_version into terms_before,version_before
    from public.visit_operations_settings where id=1 for update;
  if terms_version is not null and terms_version is not distinct from version_before
    and terms is distinct from terms_before
  then raise exception 'Change the agreement version when the wording changes';end if;
  update public.visit_operations_settings set upi_id=code,upi_display_name=label,upi_qr_object=qr,
    payment_instructions=nullif(trim(config->>'instructions'),''),
    seeker_terms_version=terms_version,seeker_terms=terms,
    origin_label=nullif(trim(config->>'origin_label'),''),
    origin_maps_url=nullif(trim(config->>'origin_maps_url'),'') where id=1;
end;
$$;
revoke execute on function public.visit_checkout_config(),public.save_visit_checkout_config(jsonb) from public,anon;
grant execute on function public.visit_checkout_config(),public.save_visit_checkout_config(jsonb) to authenticated;

commit;
