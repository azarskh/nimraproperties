begin;

alter table public.visit_operations_settings add column concierge_service_checkout_enabled boolean not null default false;
alter table public.batch1_verified_upi_references drop constraint batch1_verified_upi_references_source_table_check;
alter table public.batch1_verified_upi_references add constraint batch1_verified_upi_references_source_table_check
  check(source_table in ('visit','photoshoot','concierge_service'));

create table public.concierge_service_receipts (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references public.concierge_service_quotes(id),
  amount_paise integer not null check(amount_paise>0),
  reference text not null,
  proof text not null unique,
  state text not null default 'pending' check(state in ('pending','verified','rejected')),
  payment_id uuid unique references public.payments(id),
  submitted_by uuid not null references auth.users(id),
  checked_by uuid references auth.users(id),
  check_note text,
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  check(state<>'verified' or payment_id is not null)
);
create unique index concierge_current_service_receipt on public.concierge_service_receipts(quote_id) where state in ('pending','verified');
create unique index concierge_current_service_reference on public.concierge_service_receipts(reference) where state in ('pending','verified');
alter table public.concierge_service_receipts enable row level security;
revoke all on public.concierge_service_receipts from public,anon,authenticated;
grant select(id,quote_id,amount_paise,state,payment_id,created_at,checked_at) on public.concierge_service_receipts to service_role;

create function public.concierge_service_payer(quote uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_service_quotes q
    join public.owner_service_requests s on s.id=q.line_id
    join public.concierge_service_requests r on r.id=s.concierge_request_id
    join public.concierge_contacts c on c.id=r.contact_id
    where q.id=quote and q.status='accepted' and (
      (public.is_admin() and c.verified_at is not null)
      or (public.customer_kind()='seller' and s.owner_id=auth.uid() and c.account_id=auth.uid())))
$$;

create function public.can_access_concierge_proof(path text, operation text) returns boolean
language sql stable security definer set search_path='' as $$
  select case when path ~ '^service/[a-f0-9-]{36}/[a-f0-9-]{36}[.](png|jpg|webp)$'
    then public.concierge_service_payer(split_part(path,'/',2)::uuid) and (
      (operation='read' and exists(select 1 from public.concierge_service_receipts where proof=path))
      or (operation='upload' and exists(select 1 from public.visit_operations_settings where id=1
        and concierge_service_checkout_enabled)
        and not exists(select 1 from public.concierge_service_receipts x
          where x.quote_id=split_part(path,'/',2)::uuid and x.state in ('pending','verified')))
      or (operation='remove' and not exists(select 1 from public.concierge_service_receipts where proof=path))
    ) else false end
$$;

revoke execute on function public.concierge_service_payer(uuid) from public,anon,authenticated;
revoke execute on function public.can_access_concierge_proof(text,text) from public,anon;
grant execute on function public.can_access_concierge_proof(text,text) to authenticated;
create policy concierge_service_proof_read on storage.objects for select to authenticated
  using(bucket_id='visit-payment-evidence' and public.can_access_concierge_proof(name,'read'));
create policy concierge_service_proof_upload on storage.objects for insert to authenticated
  with check(bucket_id='visit-payment-evidence' and public.can_access_concierge_proof(name,'upload'));
create policy concierge_service_proof_remove on storage.objects for delete to authenticated
  using(bucket_id='visit-payment-evidence' and public.can_access_concierge_proof(name,'remove'));

create function public.concierge_service_payment(quote uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('amount',q.fee_paise,
    'state',coalesce(receipt.state,case when cfg.concierge_service_checkout_enabled and cfg.upi_id is not null then 'awaiting_payment' else 'disabled' end),
    'id',receipt.id,'reference',receipt.reference,'proof',receipt.proof,
    'upi_id',case when cfg.concierge_service_checkout_enabled and coalesce(receipt.state,'rejected')='rejected' and not public.is_admin() then cfg.upi_id end,
    'name',cfg.upi_display_name,'note',receipt.check_note)
  from public.concierge_service_quotes q cross join public.visit_operations_settings cfg
  left join lateral (select * from public.concierge_service_receipts x where x.quote_id=q.id
    order by x.created_at desc,x.id desc limit 1) receipt on true
  where q.id=quote and q.fee_paise>0 and cfg.id=1 and public.concierge_service_payer(quote)
$$;

create function public.submit_concierge_service_proof(quote uuid, transaction_reference text, screenshot text)
returns uuid language plpgsql security definer set search_path='' as $$
declare q public.concierge_service_quotes; receipt public.concierge_service_receipts;
  ref text:=upper(trim(transaction_reference));
begin
  if not public.concierge_service_payer(quote) or ref is null or ref !~ '^[A-Z0-9]{8,35}$'
  then raise exception 'Authorized payer and transaction reference required';end if;
  select * into strict q from public.concierge_service_quotes where id=quote and status='accepted' and fee_paise>0 for update;
  select * into receipt from public.concierge_service_receipts where quote_id=quote and state in ('pending','verified');
  if receipt.id is not null then
    if receipt.reference=ref and receipt.proof=screenshot then return receipt.id;end if;
    raise exception 'A receipt is already under review';
  end if;
  if not public.can_access_concierge_proof(screenshot,'upload')
    or split_part(screenshot,'/',2)<>quote::text
    or not exists(select 1 from storage.objects where bucket_id='visit-payment-evidence' and name=screenshot)
    or not exists(select 1 from public.visit_operations_settings where id=1 and concierge_service_checkout_enabled and upi_id is not null)
  then raise exception 'Service checkout is unavailable or proof is missing';end if;
  if exists(select 1 from public.batch1_verified_upi_references where reference=ref)
  then raise exception 'UPI reference already recorded';end if;
  insert into public.concierge_service_receipts(quote_id,amount_paise,reference,proof,submitted_by)
    values(quote,q.fee_paise,ref,screenshot,auth.uid()) returning * into receipt;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(q.line_id,auth.uid(),case when public.is_admin() then 'admin' else 'seller' end,'service_receipt_submitted');
  return receipt.id;
end;
$$;

create function public.review_concierge_service_receipt(receipt uuid, received boolean, actual_amount integer,
  actual_reference text, note text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.concierge_service_receipts; payment uuid; line uuid;
begin
  if not public.is_admin() or received is null or coalesce(length(trim(note)),0) not between 5 and 1000
  then raise exception 'Record the actual verification before saving';end if;
  select * into strict r from public.concierge_service_receipts where id=receipt for update;
  if r.state<>'pending' then raise exception 'This receipt was already reviewed';end if;
  if received then
    if r.amount_paise is distinct from actual_amount or r.reference is distinct from upper(trim(actual_reference))
      or not exists(select 1 from storage.objects where bucket_id='visit-payment-evidence' and name=r.proof)
    then raise exception 'Match the expected amount, reference and uploaded proof';end if;
    if exists(select 1 from public.payments p where p.status='verified' and upper(trim(p.reference_no))=r.reference)
    then raise exception 'UPI reference already recorded';end if;
    insert into public.batch1_verified_upi_references(reference,source_table,record_id)
      values(r.reference,'concierge_service',r.id);
    insert into public.payments(purpose,amount,method,reference_no,paid_on,status,notes)
      values('other',r.amount_paise::numeric/100,'nimra_service_upi',r.reference,
        (now() at time zone 'Asia/Kolkata')::date,'verified',trim(note)) returning id into payment;
  end if;
  update public.concierge_service_receipts set state=case when received then 'verified' else 'rejected' end,
    payment_id=payment,checked_by=auth.uid(),checked_at=now(),check_note=trim(note) where id=receipt;
  select line_id into line from public.concierge_service_quotes where id=r.quote_id;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(line,auth.uid(),'admin',case when received then 'service_receipt_verified' else 'service_receipt_rejected' end);
end;
$$;

create or replace function public.require_concierge_service_agreement() returns trigger
language plpgsql security definer set search_path='' as $$
declare code text; q public.concierge_service_quotes; cfg public.visit_operations_settings;
  local_start timestamp; local_finish timestamp;
begin
  if new.status=old.status and new.slot is not distinct from old.slot
    or new.status not in ('proposed','scheduled','completed') then return new;end if;
  select s.service_code into code from public.owner_service_requests s where s.id=new.id and s.concierge_request_id is not null;
  if not found then return new;end if;
  select x.* into q from public.concierge_service_quotes x where x.line_id=new.id and x.status='accepted';
  if not found or (q.fee_paise>0 and not exists(select 1 from public.concierge_service_receipts r
    join public.payments p on p.id=r.payment_id and p.status='verified' where r.quote_id=q.id and r.state='verified'))
  then raise exception 'Use an accepted quote with verified service payment before scheduling';end if;
  if new.status='completed' then
    if old.status<>'scheduled' or lower(old.slot)>now() then raise exception 'Complete a service after its scheduled time has begun';end if;
    update public.owner_service_requests set status='closed',updated_at=now(),updated_by=auth.uid() where id=new.id;
  end if;
  if new.status='proposed' then
    select * into strict cfg from public.visit_operations_settings where id=1;
    local_start:=lower(new.slot) at time zone 'Asia/Kolkata';
    local_finish:=upper(new.slot) at time zone 'Asia/Kolkata';
    if new.slot is null or local_start::date<>local_finish::date or local_start::time<cfg.opens_at
      or local_finish::time>cfg.closes_at or extract(isodow from local_start)::smallint<>all(cfg.working_days)
      or lower(new.slot)<now()+make_interval(mins=>cfg.minimum_notice_minutes)
      or local_start::date>(now() at time zone 'Asia/Kolkata')::date+cfg.advance_days
    then raise exception 'Choose a service slot within operating hours';end if;
    new.operational_travel_buffer:=cfg.travel_buffer_minutes;
  end if;
  if code='photography' and upper(new.slot)-lower(new.slot) is distinct from interval '30 minutes'
  then raise exception 'Choose a 30-minute photoshoot';end if;
  return new;
end;
$$;

revoke execute on function public.concierge_service_payment(uuid),
  public.submit_concierge_service_proof(uuid,text,text),public.review_concierge_service_receipt(uuid,boolean,integer,text,text) from public,anon;
grant execute on function public.concierge_service_payment(uuid),
  public.submit_concierge_service_proof(uuid,text,text),public.review_concierge_service_receipt(uuid,boolean,integer,text,text) to authenticated;
commit;
