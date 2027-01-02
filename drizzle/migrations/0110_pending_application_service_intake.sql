begin;
-- Private application-only service context; no publication or listing creation.
alter table public.concierge_service_requests add column application_id uuid references public.seller_applications(id) on delete set null;
create index concierge_service_requests_application_id_idx on public.concierge_service_requests(application_id) where application_id is not null;
alter table public.concierge_service_requests add constraint concierge_service_single_property_context check (property_id is null or application_id is null);
-- The original table/column privileges remain unchanged; no direct read grants added.
create or replace function public.submit_concierge_services_core(form jsonb, request_key uuid, access_secret text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare kana text:=public.customer_kind(); source_channel text:=form->>'source';
  phone_value text:=public.concierge_phone(form->>'phone'); email_value text:=nullif(trim(form->>'email'),'');
  contact uuid; property uuid; application uuid; app_row public.seller_applications; location_value text:=trim(form->>'location'); account uuid; owner_account uuid; line uuid; item record;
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
    and p.deleted_at is null and p.status in ('published','draft') and p.slug not like 'demo-%' and p.seller_user_id=owner_account)
  then raise exception 'Choose one of your own listings';end if;
  application:=nullif(form->>'application_id','')::uuid;
  if application is not null then
    if owner_account is null or property is not null then raise exception 'Choose one of your own pending submissions';end if;
    select a.* into app_row from public.seller_applications a where a.id=application
      and a.owner_user_id=owner_account and a.property_id is null
      and a.status in ('pending_review','under_verification','changes_requested','awaiting_payment','ready_to_publish') for share;
    if not found then raise exception 'Choose one of your own pending submissions';end if;
    -- Trusted snapshot of the selected private application; the existing workbook location keeps its reference.
    location_value:=left(concat_ws(', ',nullif(trim(app_row.ref_code),''),nullif(trim(app_row.title),''),nullif(trim(app_row.locality),'')),150);
    if coalesce(length(location_value),0)<2 then raise exception 'Pending submission lacks property details';end if;
  end if;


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
  insert into public.concierge_service_requests(contact_id,source,location,property_id,application_id,preferred_date,request_key,token_hash)
    values(contact,source_channel,location_value,property,application,nullif(form->>'preferred_date','')::date,request_key,signature)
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


create or replace function public.admin_concierge_service_queue() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb)
  from (select r.id,r.reference,r.location,r.source,r.application_id,a.ref_code as application_reference,a.title as application_title,c.full_name,c.phone,c.verified_at,c.id as contact_id,c.contact_via,r.created_at
    from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id left join public.seller_applications a on a.id=r.application_id
    where public.is_admin() order by r.created_at desc limit 100) q
$$;


create or replace function public.open_concierge_service(request uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('reference',r.reference,'location',r.location,'preferred_date',r.preferred_date,'created_at',r.created_at,
    'requester',case when public.is_admin() or c.account_id=auth.uid() or c.verified_at is not null
      then jsonb_build_object('name',c.full_name,'phone',c.phone) end,
    'admin_contact',case when public.is_admin() then jsonb_build_object('id',r.id,'reference',r.reference,'location',r.location,
      'source',r.source,'application_id',r.application_id,'application_reference',app.ref_code,'application_title',app.title,'full_name',c.full_name,'phone',c.phone,'verified_at',c.verified_at,'contact_id',c.id,'contact_via',c.contact_via,'email',c.email) end,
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
  from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id left join public.seller_applications app on app.id=r.application_id
  where r.id=request and public.concierge_service_access(request,token)
$$;

commit;
