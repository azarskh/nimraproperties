begin;

create table public.concierge_service_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default public.next_ref('CS'),
  contact_id uuid not null references public.concierge_contacts(id),
  source text not null check(source in ('website','phone','whatsapp')),
  location text not null check(length(location) between 2 and 150),
  property_id uuid references public.properties(id),
  preferred_date date,
  request_key uuid not null unique,
  token_hash bytea not null,
  expires_at timestamptz not null default(now()+interval '30 days'),
  created_at timestamptz not null default now()
);
alter table public.owner_service_requests add column concierge_request_id uuid references public.concierge_service_requests(id);
alter table public.owner_service_requests alter column owner_id drop not null;
alter table public.owner_service_requests add constraint owner_service_account_or_contact
  check(owner_id is not null or concierge_request_id is not null);

create table public.concierge_service_quotes (
  id uuid primary key default gen_random_uuid(),
  line_id uuid not null references public.owner_service_requests(id),
  version integer not null,
  scope text not null check(length(trim(scope)) between 10 and 2000),
  fee_paise integer not null check(fee_paise between 0 and 100000000),
  status text not null default 'offered' check(status in ('offered','accepted','changes_requested','declined','superseded')),
  response text,
  offered_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(line_id,version)
);
alter table public.concierge_service_requests enable row level security;
alter table public.concierge_service_quotes enable row level security;
revoke all on public.concierge_service_requests,public.concierge_service_quotes from public,anon,authenticated;
grant select(id,reference,contact_id,source,location,property_id,preferred_date,created_at)
  on public.concierge_service_requests to service_role;
grant select(id,line_id,version,fee_paise,status,created_at,responded_at) on public.concierge_service_quotes to service_role;
grant select(concierge_request_id) on public.owner_service_requests to service_role;

create function public.submit_concierge_services(form jsonb, request_key uuid, access_secret text)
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
    where r.request_key=submit_concierge_services.request_key;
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

create function public.concierge_service_access(request uuid, token text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
    where r.id=request and public.customer_kind()<>'locked'
    and (public.is_admin() or c.account_id=auth.uid()
      or (r.expires_at>now() and r.token_hash=public.concierge_token_hash(token))))
$$;

create function public.open_concierge_service(request uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('reference',r.reference,'location',r.location,'preferred_date',r.preferred_date,
    'lines',(select jsonb_agg(jsonb_build_object('id',s.id,'title',c.title,'request_notes',s.request_notes,
      'quote',(select jsonb_build_object('id',q.id,'scope',q.scope,'amount',q.fee_paise,'status',q.status,
        'version',q.version,'response',q.response) from public.concierge_service_quotes q
        where q.line_id=s.id order by q.version desc limit 1)) order by c.position,s.id)
      from public.owner_service_requests s join public.owner_services c on c.code=s.service_code
      where s.concierge_request_id=r.id))
  from public.concierge_service_requests r where r.id=request and public.concierge_service_access(request,token)
$$;

create function public.admin_concierge_service_queue() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb)
  from (select r.id,r.reference,r.location,r.source,c.full_name,c.phone,c.verified_at,c.id as contact_id,c.contact_via,r.created_at
    from public.concierge_service_requests r join public.concierge_contacts c on c.id=r.contact_id
    where public.is_admin() order by r.created_at desc limit 100) q
$$;

create function public.admin_service_share_link(request uuid) returns text
language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  update public.concierge_service_requests r set token_hash=public.concierge_token_hash(token),expires_at=now()+interval '30 days'
    where r.id=request and exists(select 1 from public.concierge_contacts c where c.id=r.contact_id and c.verified_at is not null);
  if not found then raise exception 'Verify the sale or service contact before replacing the link';end if;
  return token;
end;
$$;

create function public.admin_offer_concierge_service(line uuid, scope text, fee_paise integer)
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
  update public.owner_service_requests set status='quoted',quoted_fee_paise=admin_offer_concierge_service.fee_paise,
    updated_at=now(),updated_by=auth.uid() where id=line;
end;
$$;

create function public.respond_concierge_service(quote uuid, token text, response text, notes text default null)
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
  update public.concierge_service_quotes set status=respond_concierge_service.response,response=nullif(trim(notes),''),responded_at=now() where id=quote;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(q.line_id,auth.uid(),case when auth.uid() is not null then 'seller' else 'guest' end,
      'concierge_service_quote_response',jsonb_build_object('quote_version',q.version,'response',response));
end;
$$;

-- Legacy screens cannot accidentally overwrite the versioned concierge quote.
create or replace function public.manage_owner_service_request(
  request uuid, next_status text, price_paise integer, response text
) returns void language plpgsql security definer set search_path='' as $$
declare old_status text;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if next_status is null or next_status not in ('contacted','quoted','closed','cancelled')
    or price_paise<0 or (next_status='quoted' and price_paise is null)
    or coalesce(length(trim(response)),0) not between 5 and 2000
  then raise exception 'Enter a status and a response for the owner';end if;
  select status into strict old_status from public.owner_service_requests
    where id=request and concierge_request_id is null for update;
  if old_status in ('closed','cancelled') then raise exception 'This service request is closed';end if;
  update public.owner_service_requests set status=next_status,quoted_fee_paise=price_paise,
    response_notes=trim(response),updated_at=now(),updated_by=auth.uid() where id=request;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(request,auth.uid(),'admin','service_request_updated',jsonb_build_object('status',next_status));
end;
$$;

-- Do not schedule a charged concierge service through the legacy calendar
-- until it has a supported, verified settlement path.
create function public.require_concierge_service_agreement() returns trigger
language plpgsql security definer set search_path='' as $$
declare code text; accepted_fee integer;
begin
  if new.status=old.status or new.status not in ('proposed','scheduled','completed') then return new;end if;
  select s.service_code into code from public.owner_service_requests s where s.id=new.id and s.concierge_request_id is not null;
  if not found then return new;end if;
  select q.fee_paise into accepted_fee from public.concierge_service_quotes q where q.line_id=new.id and q.status='accepted';
  if not found or accepted_fee<>0 then raise exception 'Use an accepted quote with verified service payment before scheduling';end if;
  if code='photography' and upper(new.slot)-lower(new.slot) is distinct from interval '30 minutes'
  then raise exception 'Choose a 30-minute photoshoot';end if;
  return new;
end;
$$;
create trigger concierge_service_agreement_guard before update of status,slot on public.appointments
  for each row execute function public.require_concierge_service_agreement();

revoke execute on function public.concierge_service_access(uuid,text),public.require_concierge_service_agreement() from public,anon,authenticated;
revoke execute on function public.admin_concierge_service_queue(),public.admin_service_share_link(uuid),
  public.admin_offer_concierge_service(uuid,text,integer) from public,anon;
grant execute on function public.admin_concierge_service_queue(),public.admin_service_share_link(uuid),
  public.admin_offer_concierge_service(uuid,text,integer) to authenticated;
revoke execute on function public.submit_concierge_services(jsonb,uuid,text),public.open_concierge_service(uuid,text),
  public.respond_concierge_service(uuid,text,text,text) from public;
grant execute on function public.submit_concierge_services(jsonb,uuid,text),public.open_concierge_service(uuid,text),
  public.respond_concierge_service(uuid,text,text,text) to anon,authenticated;
commit;
