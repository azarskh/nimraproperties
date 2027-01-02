begin;

-- Inspection is a pre-quote operational requirement, not a billable visit.
create table public.concierge_service_operations (
  line_id uuid primary key references public.owner_service_requests(id),
  inspection_state text not null default 'not_required' check(inspection_state in ('not_required','required','scheduled','completed')),
  inspection_instructions text,
  inspection_at timestamptz,
  inspected_at timestamptz,
  work_started_at timestamptz,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.concierge_service_operations enable row level security;
revoke all on public.concierge_service_operations from public,anon,authenticated,service_role;

create function public.admin_set_service_inspection(line uuid,decision text,instructions text,scheduled_at timestamptz default null)
returns void language plpgsql security definer set search_path='' as $$
declare prior public.concierge_service_operations;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if decision is null or decision not in ('not_required','required','scheduled','completed')
    or length(coalesce(instructions,''))>1000
    or (decision in ('required','scheduled','completed') and length(trim(coalesce(instructions,'')))<5)
    or (decision='scheduled' and (scheduled_at is null or scheduled_at<=now()))
  then raise exception 'Enter inspection details and valid schedule';end if;
  perform 1 from public.owner_service_requests s where s.id=line and s.concierge_request_id is not null for update;
  if not found or exists(select 1 from public.concierge_service_quotes q where q.line_id=line and q.status in ('offered','accepted'))
    then raise exception 'Record inspection requirements before offering a quotation';end if;
  select * into prior from public.concierge_service_operations o where o.line_id=line for update;
  if decision='completed' and coalesce(prior.inspection_state,'not_required') not in ('required','scheduled')
    then raise exception 'First record that a physical inspection is required';end if;
  if decision='completed' and prior.inspection_state='scheduled' and prior.inspection_at>now()
    then raise exception 'Complete the inspection after its scheduled time';end if;
  insert into public.concierge_service_operations as o(line_id,inspection_state,inspection_instructions,inspection_at,inspected_at,updated_by)
    values(line,decision,nullif(trim(instructions),''),case when decision='scheduled' then scheduled_at when decision='completed' then prior.inspection_at end,
      case when decision='completed' then now() end,auth.uid())
  on conflict(line_id) do update set inspection_state=excluded.inspection_state,
    inspection_instructions=excluded.inspection_instructions,inspection_at=excluded.inspection_at,
    inspected_at=excluded.inspected_at,updated_by=excluded.updated_by,updated_at=now();
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(line,auth.uid(),'admin','service_inspection_updated',jsonb_build_object('state',decision));
end;
$$;

alter function public.admin_offer_concierge_service(uuid,text,integer) rename to admin_offer_concierge_service_core;
create or replace function public.admin_offer_concierge_service_core(line uuid, scope text, fee_paise integer)
returns void language plpgsql security definer set search_path='' as $$
declare next_version integer;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  perform 1 from public.owner_service_requests s where s.id=line and s.concierge_request_id is not null for update;
  if not found or exists(select 1 from public.concierge_service_quotes q where q.line_id=line and q.status='accepted')
  then raise exception 'An accepted service quote cannot be changed';end if;
  if coalesce(length(trim(scope)),0) not between 10 and 2000 or fee_paise is null or fee_paise not between 0 and 100000000
  then raise exception 'Supply an itemized scope and confirmed price';end if;
  select coalesce(max(q.version),0)+1 into next_version from public.concierge_service_quotes q where q.line_id=line;
  update public.concierge_service_quotes set status='superseded' where line_id=line and status='offered';
  insert into public.concierge_service_quotes(line_id,version,scope,fee_paise,offered_by)
    values(line,next_version,trim(scope),fee_paise,auth.uid());
  update public.owner_service_requests set status='quoted',quoted_fee_paise=admin_offer_concierge_service_core.fee_paise,
    updated_at=now(),updated_by=auth.uid() where id=line;
end;
$$;
revoke execute on function public.admin_offer_concierge_service_core(uuid,text,integer) from public,anon,authenticated;
create function public.admin_offer_concierge_service(line uuid,scope text,fee_paise integer)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  perform 1 from public.owner_service_requests s where s.id=line and s.concierge_request_id is not null for update;
  if not found then raise exception 'Service unavailable';end if;
  if exists(select 1 from public.concierge_service_operations o where o.line_id=line and o.inspection_state in ('required','scheduled'))
    then raise exception 'Complete the required physical inspection before preparing a quotation';end if;
  perform public.admin_offer_concierge_service_core(line,scope,fee_paise);
end;
$$;

-- Record actual start only for the scheduled service, not inferred from the calendar.
create function public.admin_start_concierge_service(line uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select a0.* into strict a from public.appointments a0 join public.owner_service_requests s on s.id=a0.id
    where a0.id=line and s.concierge_request_id is not null for update of a0;
  if a.status<>'scheduled' or lower(a.slot)>now() then raise exception 'Start a scheduled service after its agreed start time';end if;
  if exists(select 1 from public.concierge_service_operations o where o.line_id=line and o.work_started_at>=lower(a.slot)) then return;end if;
  insert into public.concierge_service_operations as o(line_id,work_started_at,updated_by)
    values(line,now(),auth.uid()) on conflict(line_id) do update
      set work_started_at=excluded.work_started_at,updated_at=now(),updated_by=auth.uid();
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action)
    values(line,auth.uid(),'admin','service_work_started');
end;
$$;

alter function public.respond_concierge_service(uuid,text,text,text) rename to respond_concierge_service_core;
create or replace function public.respond_concierge_service_core(quote uuid, token text, response text, notes text default null)
returns void language plpgsql security definer set search_path='' as $$
declare q public.concierge_service_quotes; r public.concierge_service_requests;
begin
  if response is null or response not in ('accepted','changes_requested','declined')
    or length(coalesce(notes,''))>1000 or (response='changes_requested' and length(trim(coalesce(notes,'')))<5)
  then raise exception 'Choose an outcome and specify any changes';end if;
  select r0.* into strict r from public.concierge_service_quotes q0
    join public.owner_service_requests s on s.id=q0.line_id
    join public.concierge_service_requests r0 on r0.id=s.concierge_request_id
    where q0.id=quote and public.concierge_service_access(r0.id,token)
    for update of s;
  select * into strict q from public.concierge_service_quotes where id=quote for update;
  if public.is_admin() then raise exception 'Only the verified recipient can respond';end if;
  if response='accepted' and not exists(select 1 from public.concierge_contacts c where c.id=r.contact_id
    and (c.account_id=auth.uid() or c.verified_at is not null))
  then raise exception 'Nimra must verify the contact before accepting this quote';end if;
  if q.status=response then return;end if;
  if q.status<>'offered' then raise exception 'Open the latest quote';end if;
  update public.concierge_service_quotes set status=respond_concierge_service_core.response,response=nullif(trim(notes),''),responded_at=now() where id=quote;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(q.line_id,auth.uid(),case when auth.uid() is not null then 'seller' else 'guest' end,
      'concierge_service_quote_response',jsonb_build_object('quote_version',q.version,'response',response));
end;
$$;
revoke execute on function public.respond_concierge_service_core(uuid,text,text,text) from public,anon,authenticated;
create function public.respond_concierge_service(quote uuid,token text,response text,notes text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
  if response='accepted' then raise exception 'Accept the current Nimra Terms and Conditions before proceeding';end if;
  perform public.respond_concierge_service_core(quote,token,response,notes);
end;
$$;
create function public.respond_concierge_service_terms(quote uuid,token text,response text,notes text,terms_version text,accepted_terms boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if response='accepted' then perform public.require_nimra_terms(terms_version,accepted_terms,false);end if;
  perform public.respond_concierge_service_core(quote,token,response,notes);
  if response='accepted' and not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='service_quote' and a.record_id=quote and a.action='service_quote_accept' and a.version=terms_version) then
    perform public.record_nimra_terms('service_quote',quote,'service_quote_accept',terms_version,accepted_terms,false,'private_link');
  end if;
end;
$$;

-- Intake consent is distinct from accepting a price. Preserve request idempotency.
alter function public.submit_concierge_services(jsonb,uuid,text) rename to submit_concierge_services_core;
create or replace function public.submit_concierge_services_core(form jsonb, request_key uuid, access_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare kana text:=public.customer_kind(); source_channel text:=form->>'source';
  phone_value text:=public.concierge_phone(form->>'phone'); email_value text:=nullif(trim(form->>'email'),'');
  contact uuid; property uuid; account uuid; owner_account uuid; line uuid; item record;
  service_request public.concierge_service_requests; signature bytea:=public.concierge_token_hash(access_secret);
begin
  if request_key is null or signature is null or kana='locked'
    or coalesce(source_channel,'') not in ('website','phone','whatsapp')
    or (source_channel<>'website' and kana<>'admin')
    or coalesce(length(trim(form->>'name')),0) not between 2 and 100
    or coalesce(length(trim(form->>'location')),0) not between 2 and 150
    or phone_value is null or (email_value is not null and (length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
    or coalesce(form->>'contact_via','') not in ('website','phone','whatsapp')
    or form->'consent' is distinct from 'true'::jsonb or jsonb_typeof(form->'items') is distinct from 'array'
    or jsonb_array_length(form->'items') not between 1 and 8 or pg_column_size(form)>14000
  then raise exception 'Check the property details, contact consent and selected services';end if;
  if exists(select 1 from jsonb_array_elements(form->'items') e left join public.owner_services s
      on s.code=e->>'code' and s.available and s.code not in ('video','promotion')
      where s.code is null or coalesce(length(trim(e->>'notes')),0) not between 5 and 1500)
    or jsonb_array_length(form->'items')<>(select count(distinct e->>'code') from jsonb_array_elements(form->'items') e)
  then raise exception 'Select distinct available services and describe the work needed';end if;
  property:=nullif(form->>'property_id','')::uuid;
  if kana in ('seller','buyer') then account:=auth.uid();end if;
  if kana='seller' then owner_account:=auth.uid();end if;
  if property is not null and not exists(select 1 from public.properties p where p.id=property
    and p.deleted_at is null and p.status='published' and p.slug not like 'demo-%' and p.seller_user_id=owner_account)
  then raise exception 'Choose one of your own listings';end if;

  perform pg_advisory_xact_lock(hashtextextended(request_key::text,1));
  select r.* into service_request from public.concierge_service_requests r
    where r.request_key=submit_concierge_services_core.request_key;
  if found then
    if service_request.token_hash is distinct from signature then raise exception 'Start a new service request';end if;
    return jsonb_build_object('id',service_request.id,'reference',service_request.reference);
  end if;
  if account is not null then
    insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
      values(account,trim(form->>'name'),phone_value,email_value,form->>'contact_via')
      on conflict(account_id) do update set contact_via=excluded.contact_via,consent_at=now(),updated_at=now()
      returning c.id into contact;
  else
    insert into public.concierge_contacts(full_name,phone,email,contact_via)
      values(trim(form->>'name'),phone_value,email_value,form->>'contact_via') returning id into contact;
  end if;
  insert into public.concierge_service_requests(contact_id,source,location,property_id,preferred_date,request_key,token_hash)
    values(contact,source_channel,trim(form->>'location'),property,nullif(form->>'preferred_date','')::date,request_key,signature)
    returning * into service_request;
  for item in select e->>'code' as code,trim(e->>'notes') as notes from jsonb_array_elements(form->'items') e loop
    insert into public.appointments(kind,seller,property_id,preferences)
      values('assistance',owner_account,property,item.notes) returning id into line;
    insert into public.owner_service_requests(id,owner_id,property_id,service_code,request_notes,concierge_request_id)
      values(line,owner_account,property,item.code,item.notes,service_request.id);
  end loop;
  return jsonb_build_object('id',service_request.id,'reference',service_request.reference);
end;
$$;
revoke execute on function public.submit_concierge_services_core(jsonb,uuid,text) from public,anon,authenticated;
create function public.submit_concierge_services_with_terms(form jsonb,request_key uuid,access_secret text,
  terms_version text,accepted_terms boolean,assisted boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare receipt jsonb; request_id uuid; channel text;
begin
  perform public.require_nimra_terms(terms_version,accepted_terms,assisted);
  receipt:=public.submit_concierge_services_core(form,request_key,access_secret);
  request_id:=(receipt->>'id')::uuid;
  channel:=case when assisted and form->>'source' in ('phone','whatsapp') then form->>'source' else 'website' end;
  if not exists(select 1 from public.nimra_terms_acceptances a where a.record_kind='service_request' and a.record_id=request_id
      and a.action='service_request_submit' and a.version=terms_version) then
    perform public.record_nimra_terms('service_request',request_id,'service_request_submit',terms_version,accepted_terms,assisted,channel);
  end if;
  return receipt;
end;
$$;
revoke execute on function public.submit_concierge_services_with_terms(jsonb,uuid,text,text,boolean,boolean) from public;
grant execute on function public.submit_concierge_services_with_terms(jsonb,uuid,text,text,boolean,boolean) to anon,authenticated;

-- Customer details and verified receipts are returned only to the verified
-- recipient or authorised Admin/account. Storage proof paths are never returned here.
create or replace function public.open_concierge_service(request uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('reference',r.reference,'location',r.location,'preferred_date',r.preferred_date,'created_at',r.created_at,
    'requester',case when public.is_admin() or c.account_id=auth.uid() or c.verified_at is not null
      then jsonb_build_object('name',c.full_name,'phone',c.phone) end,
    'admin_contact',case when public.is_admin() then jsonb_build_object('id',r.id,'reference',r.reference,'location',r.location,
      'source',r.source,'full_name',c.full_name,'phone',c.phone,'verified_at',c.verified_at,'contact_id',c.id,'contact_via',c.contact_via,'email',c.email) end,
    'lines',(select jsonb_agg(jsonb_build_object('id',s.id,'title',cat.title,'request_notes',s.request_notes,
      'inspection_state',coalesce(o.inspection_state,'not_required'),'inspection_instructions',o.inspection_instructions,
      'inspection_at',o.inspection_at,'inspected_at',o.inspected_at,'appointment_status',a.status,
      'scheduled_at',case when a.status in ('scheduled','completed') then lower(a.slot) end,
      'work_started_at',o.work_started_at,
      'quote',(select jsonb_build_object('id',q.id,'scope',q.scope,'amount',q.fee_paise,'status',q.status,
        'version',q.version,'response',q.response,'created_at',q.created_at,'responded_at',q.responded_at,
        'payment_state',case when q.fee_paise=0 then 'no_payment_required' when q.status<>'accepted' then null else
          coalesce((select case when v.state='verified' and (p.id is null or p.status<>'verified') then 'pending' else v.state end
            from public.concierge_service_receipts v left join public.payments p on p.id=v.payment_id where v.quote_id=q.id order by v.created_at desc,v.id desc limit 1),
            (select case when cfg.concierge_service_checkout_enabled and cfg.upi_id is not null then 'awaiting_payment' else 'disabled' end from public.visit_operations_settings cfg where cfg.id=1)) end,
        'receipt',case when public.is_admin() or c.account_id=auth.uid() or c.verified_at is not null then
          (select jsonb_build_object('id',v.id,'amount',v.amount_paise,'reference',v.reference,'verified_at',v.checked_at)
          from public.concierge_service_receipts v join public.payments p on p.id=v.payment_id and p.status='verified'
          where v.quote_id=q.id and v.state='verified' and v.checked_at is not null and v.amount_paise=q.fee_paise limit 1) end)
        from public.concierge_service_quotes q where q.line_id=s.id order by q.version desc limit 1)) order by cat.position,s.id)
      from public.owner_service_requests s join public.owner_services cat on cat.code=s.service_code
      join public.appointments a on a.id=s.id left join public.concierge_service_operations o on o.line_id=s.id
      where s.concierge_request_id=r.id))
  from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
  where r.id=request and public.concierge_service_access(request,token)
$$;
revoke execute on function public.admin_set_service_inspection(uuid,text,text,timestamptz),public.admin_start_concierge_service(uuid),public.admin_offer_concierge_service(uuid,text,integer) from public,anon;
grant execute on function public.admin_set_service_inspection(uuid,text,text,timestamptz),public.admin_start_concierge_service(uuid),public.admin_offer_concierge_service(uuid,text,integer) to authenticated;
revoke execute on function public.respond_concierge_service(uuid,text,text,text),public.respond_concierge_service_terms(uuid,text,text,text,text,boolean) from public;
grant execute on function public.respond_concierge_service(uuid,text,text,text),public.respond_concierge_service_terms(uuid,text,text,text,text,boolean) to anon,authenticated;
commit;
