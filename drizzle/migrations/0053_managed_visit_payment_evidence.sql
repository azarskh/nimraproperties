begin;

alter table public.visit_operations_settings add column upi_mobile text
  check (upi_mobile is null or (upi_mobile ~ '^[6-9][0-9]{9}$' and upi_id is not null));
alter table public.managed_visit_payments
  add column upi_mobile text check (upi_mobile ~ '^[6-9][0-9]{9}$'),
  add column screenshot_object text unique;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('visit-payment-evidence','visit-payment-evidence',false,5242880,
        array['image/png','image/jpeg','image/webp']);

create function public.can_access_visit_payment_evidence(object_name text, access_mode text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.managed_visit_payments p
    join public.managed_visit_acceptances a on a.id=p.acceptance_id
    join public.appointments ap on ap.id=p.appointment_id
    where split_part(object_name,'/',1)=a.buyer_id::text
      and split_part(object_name,'/',2)=p.acceptance_id::text
      and object_name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](png|jpg|webp)$'
      and (
        (access_mode='read' and object_name=p.screenshot_object and
          (public.is_admin() or (public.customer_kind()='buyer' and a.buyer_id=auth.uid())))
        or (public.customer_kind()='buyer' and a.buyer_id=auth.uid() and (
          (access_mode='upload' and p.state='awaiting_payment' and a.invalidated_at is null
            and ap.status in ('proposed','awaiting_confirmation') and ap.slot=a.proposal_slot
            and lower(ap.slot)>now())
          or (access_mode in ('read','remove') and p.screenshot_object is distinct from object_name)
        ))
      )
  );
$$;
revoke execute on function public.can_access_visit_payment_evidence(text,text) from public,anon;
grant execute on function public.can_access_visit_payment_evidence(text,text) to authenticated;
create policy managed_visit_evidence_read on storage.objects for select to authenticated
  using (bucket_id='visit-payment-evidence' and public.can_access_visit_payment_evidence(name,'read'));
create policy managed_visit_evidence_upload on storage.objects for insert to authenticated
  with check (bucket_id='visit-payment-evidence' and public.can_access_visit_payment_evidence(name,'upload'));
create policy managed_visit_evidence_remove on storage.objects for delete to authenticated
  using (bucket_id='visit-payment-evidence' and public.can_access_visit_payment_evidence(name,'remove'));

create function public.snapshot_visit_payment_mobile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  select upi_mobile into new.upi_mobile from public.visit_operations_settings where id=1;
  return new;
end;
$$;
revoke execute on function public.snapshot_visit_payment_mobile() from public,anon,authenticated;
create trigger snapshot_visit_payment_mobile before insert on public.managed_visit_payments
for each row execute function public.snapshot_visit_payment_mobile();

alter function public.visit_checkout_config() rename to visit_checkout_config_base;
alter function public.save_visit_checkout_config(jsonb) rename to save_visit_checkout_config_base;
revoke execute on function public.visit_checkout_config_base(),
  public.save_visit_checkout_config_base(jsonb) from public,anon,authenticated;

create function public.visit_checkout_config() returns jsonb
language sql stable security definer set search_path='' as $$
  select public.visit_checkout_config_base() || jsonb_build_object('upi_mobile',upi_mobile)
  from public.visit_operations_settings where id=1 and public.is_admin();
$$;

create function public.save_visit_checkout_config(config jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare mobile text:=nullif(trim(config->>'upi_mobile'),'');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if mobile is not null and (mobile !~ '^[6-9][0-9]{9}$'
    or nullif(trim(config->>'upi_id'),'') is null
    or (config->>'upi_mobile_verified') is distinct from 'on')
  then raise exception 'Verify the UPI-linked mobile number before saving';end if;
  -- Clear the previous value before the base function can change or remove its associated UPI ID.
  update public.visit_operations_settings set upi_mobile=null where id=1;
  perform public.save_visit_checkout_config_base(config);
  update public.visit_operations_settings set upi_mobile=mobile where id=1;
end;
$$;

alter function public.managed_visit_payment_status(uuid) rename to managed_visit_payment_status_base;
revoke execute on function public.managed_visit_payment_status_base(uuid) from public,anon,authenticated;
create function public.managed_visit_payment_status(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select s.data || jsonb_build_object(
    'upi_mobile',case when s.data->>'upi_id' is not null then p.upi_mobile end,
    'screenshot_object',p.screenshot_object,'submitted_at',p.submitted_at,
    'receipt_reference',p.receipt_reference,'received_at',p.received_at)
  from (select public.managed_visit_payment_status_base(appointment) as data) s
  join public.managed_visit_payments p on p.acceptance_id=(s.data->>'acceptance_id')::uuid;
$$;

alter function public.submit_managed_visit_payment(uuid,text) rename to submit_managed_visit_payment_base;
revoke execute on function public.submit_managed_visit_payment_base(uuid,text) from public,anon,authenticated;
create function public.submit_managed_visit_payment(acceptance uuid, reference text, screenshot text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.managed_visit_payments; booking_id uuid;
begin
  if public.customer_kind() is distinct from 'buyer' then raise exception 'Seeker required';end if;
  select a.appointment_id into strict booking_id from public.managed_visit_acceptances a
    where a.id=acceptance and a.buyer_id=auth.uid();
  perform 1 from public.appointments where id=booking_id for update;
  select * into strict p from public.managed_visit_payments where acceptance_id=acceptance for update;
  if p.state='pending_verification' and p.submitted_reference=upper(trim(reference))
    and p.screenshot_object=screenshot then return;end if;
  if p.state<>'awaiting_payment' then raise exception 'Payment has already been submitted';end if;
  if split_part(screenshot,'/',2) is distinct from acceptance::text
    or not coalesce(public.can_access_visit_payment_evidence(screenshot,'upload'),false)
    or not exists(select 1 from storage.objects where bucket_id='visit-payment-evidence' and name=screenshot)
  then raise exception 'Upload a payment screenshot for this booking first';end if;
  perform public.submit_managed_visit_payment_base(acceptance,reference);
  update public.managed_visit_payments set screenshot_object=screenshot where acceptance_id=acceptance;
end;
$$;

revoke execute on function public.review_managed_visit_payment(uuid,boolean,text,timestamptz,text,boolean)
  from public,anon,authenticated;
create function public.review_managed_visit_payment_with_evidence(
  acceptance uuid, received boolean, receipt text, received_at timestamptz, note text,
  cash_exception boolean default false, receipt_checked boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare booking_id uuid; payment_state text;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select a.appointment_id into strict booking_id from public.managed_visit_acceptances a where a.id=acceptance;
  perform 1 from public.appointments where id=booking_id for update;
  select state into strict payment_state from public.managed_visit_payments where acceptance_id=acceptance for update;
  if cash_exception and payment_state<>'awaiting_payment'
  then raise exception 'A submitted UPI payment cannot be reviewed as cash';end if;
  if received and not coalesce(receipt_checked,false)
  then raise exception 'Check the actual receipt before confirming payment';end if;
  if received and not coalesce(cash_exception,false) and not exists (
    select 1 from public.managed_visit_payments p join storage.objects o
      on o.bucket_id='visit-payment-evidence' and o.name=p.screenshot_object
    where p.acceptance_id=acceptance
  ) then raise exception 'A payment screenshot is required for UPI verification';end if;
  perform public.review_managed_visit_payment(acceptance,received,receipt,received_at,note,
    coalesce(cash_exception,false));
end;
$$;

revoke execute on function public.visit_checkout_config(),public.save_visit_checkout_config(jsonb),
  public.managed_visit_payment_status(uuid),public.submit_managed_visit_payment(uuid,text,text),
  public.review_managed_visit_payment_with_evidence(uuid,boolean,text,timestamptz,text,boolean,boolean) from public,anon;
grant execute on function public.visit_checkout_config(),public.save_visit_checkout_config(jsonb),
  public.managed_visit_payment_status(uuid),public.submit_managed_visit_payment(uuid,text,text),
  public.review_managed_visit_payment_with_evidence(uuid,boolean,text,timestamptz,text,boolean,boolean) to authenticated;

commit;
