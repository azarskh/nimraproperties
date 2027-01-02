begin;

-- Allow an active Owner to request quoted work on their own pending/private draft.
-- No property or listing is created or updated by this intake. Unlisted work remains
-- a private concierge request with property_id NULL and the existing scoped location.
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
    and p.deleted_at is null and p.status in ('published','draft') and p.slug not like 'demo-%' and p.seller_user_id=owner_account)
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

-- Keep the existing entry point and access grants. Promotion specifically requires
-- an existing active published listing; retain other historical enquiry behavior.
create or replace function public.request_owner_service(service text, property uuid, notes text) returns uuid
language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
  if public.customer_kind() is distinct from 'seller' then raise exception 'Owner account required';end if;
  if service in ('photography','video')
    or not exists(select 1 from public.owner_services where code=service and available)
    or coalesce(length(trim(notes)),0) not between 5 and 2000
    or (service='promotion' and (property is null or not exists(select 1 from public.properties p where p.id=property and p.seller_user_id=auth.uid() and p.status='published' and p.deleted_at is null and p.slug not like 'demo-%')))
    or (property is not null and not exists(select 1 from public.properties where properties.id=property
      and seller_user_id=auth.uid() and deleted_at is null))
  then raise exception 'Choose an available service and enter the request details';end if;
  insert into public.appointments(kind,seller,property_id,preferences)
    values('assistance',auth.uid(),property,trim(notes)) returning appointments.id into id;
  insert into public.owner_service_requests(id,owner_id,property_id,service_code,request_notes)
    values(id,auth.uid(),property,service,trim(notes));
  return id;
end;
$$;

commit;
