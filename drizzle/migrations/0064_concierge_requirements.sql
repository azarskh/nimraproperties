begin;

create table public.concierge_contacts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid unique references auth.users(id),
  owner_contact_id uuid unique references public.seller_contacts(id),
  full_name text not null check (length(full_name) between 2 and 100),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  email text check (length(email)<=254),
  contact_via text not null check (contact_via in ('website','phone','whatsapp')),
  consent_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Shared phone numbers are a lookup hint, never proof that two people are the same.
create index concierge_contact_phone on public.concierge_contacts(phone);
create table public.concierge_requirements (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default public.next_ref('RQ'),
  contact_id uuid not null references public.concierge_contacts(id),
  source text not null check (source in ('website','whatsapp','phone')),
  criteria jsonb not null,
  request_key uuid not null unique,
  guest_secret_hash bytea not null,
  status text not null default 'matching'
    check (status in ('matching','awaiting_selection','visit_requested','follow_up','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index concierge_requirement_queue on public.concierge_requirements(status,created_at desc);
create index concierge_requirement_contact on public.concierge_requirements(contact_id,created_at desc);

create table public.concierge_collections (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.concierge_requirements(id),
  version integer not null,
  token_hash bytea not null unique,
  expires_at timestamptz not null default (now()+interval '14 days'),
  revoked_at timestamptz,
  opened_at timestamptz,
  manually_shared_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(requirement_id,version)
);

create table public.concierge_collection_properties (
  collection_id uuid not null references public.concierge_collections(id),
  property_id uuid not null references public.properties(id),
  position integer not null check(position between 1 and 12),
  snapshot_title text not null,
  primary key(collection_id,property_id),
  unique(collection_id,position)
);

create table public.concierge_visit_selections (
  id uuid primary key default gen_random_uuid(),
  requirement_id uuid not null references public.concierge_requirements(id),
  collection_id uuid references public.concierge_collections(id),
  appointment_id uuid not null unique references public.appointments(id),
  request_key uuid not null unique,
  property_ids uuid[] not null check(cardinality(property_ids) between 1 and 3),
  preferred_date date not null,
  preferred_time time not null,
  created_at timestamptz not null default now()
);

alter table public.managed_visit_requests
  add column concierge_requirement_id uuid references public.concierge_requirements(id),
  alter column buyer_id drop not null,
  add constraint managed_visit_buyer_or_concierge_check check (
    buyer_id is not null or (free_guided_visit and concierge_requirement_id is not null)
  );

alter table public.concierge_contacts enable row level security;
alter table public.concierge_requirements enable row level security;
alter table public.concierge_collections enable row level security;
alter table public.concierge_collection_properties enable row level security;
alter table public.concierge_visit_selections enable row level security;
revoke all on public.concierge_contacts,public.concierge_requirements,public.concierge_collections,
  public.concierge_collection_properties,public.concierge_visit_selections from public,anon,authenticated;
-- Portal operations use the narrowly scoped routines below. No direct customer grants.
grant select(id,account_id,owner_contact_id,contact_via,verified_at,created_at,updated_at) on public.concierge_contacts to service_role;
grant select(id,reference,contact_id,source,criteria,status,created_at,updated_at)
  on public.concierge_requirements to service_role;
grant select(id,requirement_id,version,expires_at,revoked_at,opened_at,manually_shared_at,created_at)
  on public.concierge_collections to service_role;
grant select on public.concierge_collection_properties,public.concierge_visit_selections to service_role;

create function public.concierge_token_hash(value text) returns bytea
language sql immutable strict set search_path='' as $$
  select case when value ~ '^[0-9a-f]{64}$' then sha256(convert_to(value,'UTF8')) end
$$;

create function public.concierge_phone(value text) returns text
language sql immutable strict set search_path='' as $$
  select case when digits ~ '^[6-9][0-9]{9}$' then '+91'||digits
    when digits ~ '^00[1-9][0-9]{7,14}$' then '+'||substring(digits from 3)
    when digits ~ '^\+[1-9][0-9]{7,14}$' then digits end
  from (select regexp_replace(trim(value),'[[:space:]().-]','','g') as digits) s
$$;

create function public.concierge_validate_criteria(value jsonb) returns void
language plpgsql immutable set search_path='' as $$
declare item text; capped integer; minimum numeric; maximum numeric;
begin
  if jsonb_typeof(value) is distinct from 'object' or pg_column_size(value)>3500
    or coalesce(value->>'purpose','') not in ('sell','rent','lease')
    or value - array['purpose','categories','types','bhk','localities','flexible_localities',
      'min_price','max_price','min_area','available_by','furnishing','notes'] <> '{}'::jsonb
  then raise exception 'Check your property requirements';end if;
  foreach item in array array['categories','types','bhk','localities','flexible_localities'] loop
    if value ? item then
      capped:=case when item='categories' then 3 else 12 end;
      if jsonb_typeof(value->item) is distinct from 'array'
        or jsonb_array_length(value->item)>capped
        or exists(select 1 from jsonb_array_elements(value->item) e
          where jsonb_typeof(e) is distinct from 'string' or length(trim(e#>>'{}')) not between 1 and 70
            or (item='categories' and e#>>'{}' not in ('residential','commercial','plot')))
      then raise exception 'Check your property requirements';end if;
    end if;
  end loop;
  foreach item in array array['min_price','max_price','min_area'] loop
    if value ? item and (jsonb_typeof(value->item) is distinct from 'number'
      or (value->>item)::numeric not between 0 and 1000000000000)
    then raise exception 'Check the budget and area';end if;
  end loop;
  minimum:=(value->>'min_price')::numeric; maximum:=(value->>'max_price')::numeric;
  if minimum>maximum or length(value->>'notes')>1000 or length(value->>'furnishing')>40
    or (value ? 'available_by' and (value->>'available_by') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
  then raise exception 'Check the budget, timeline and notes';end if;
  if value ? 'available_by' then perform (value->>'available_by')::date;end if;
end;
$$;

create function public.submit_concierge_requirement(
  form jsonb, request_key uuid, access_secret text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare contact uuid; prior public.concierge_requirements; name text:=trim(form->>'name');
  phone_value text:=public.concierge_phone(form->>'phone'); email_value text:=nullif(trim(form->>'email'),'');
  kana text:=public.customer_kind(); account uuid; contact_channel text:=form->>'contact_via';
  request_hash bytea:=public.concierge_token_hash(access_secret);
  source_channel text:=coalesce(form->>'source','website');
begin
  if request_key is null or request_hash is null or kana='locked' then
    raise exception 'Start a new request or complete account recovery';end if;
  if source_channel not in ('website','whatsapp','phone')
    or (source_channel<>'website' and kana<>'admin')
    or coalesce(contact_channel,'') not in ('website','phone','whatsapp')
    or name is null or length(name) not between 2 and 100 or phone_value is null
    or (email_value is not null and (length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
    or form->'consent' is distinct from 'true'::jsonb
  then raise exception 'Check your contact information and permission to follow up';end if;
  perform public.concierge_validate_criteria(form->'criteria');
  perform pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  select r.* into prior from public.concierge_requirements r
    where r.request_key=submit_concierge_requirement.request_key;
  if found then
    if prior.guest_secret_hash is distinct from request_hash then raise exception 'Start a new request';end if;
    return jsonb_build_object('id',prior.id,'reference',prior.reference);
  end if;
  if kana in ('seller','buyer') then
    account:=auth.uid();
    -- For an existing account, do not overwrite a previously verified contact.
    insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
      values(account,name,phone_value,email_value,contact_channel)
      on conflict(account_id) do update set contact_via=excluded.contact_via,consent_at=now(),updated_at=now()
      returning c.id into contact;
  elsif kana='admin' and nullif(form->>'contact_id','') is not null then
    select c.id into strict contact from public.concierge_contacts c
      where c.id=(form->>'contact_id')::uuid and c.verified_at is not null and c.phone=phone_value;
  else
    insert into public.concierge_contacts(full_name,phone,email,contact_via)
      values(name,phone_value,email_value,contact_channel) returning id into contact;
  end if;
  insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
    values(contact,source_channel,form->'criteria',request_key,request_hash) returning * into prior;
  return jsonb_build_object('id',prior.id,'reference',prior.reference);
end;
$$;

create function public.concierge_can_read(requirement uuid, access_secret text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
    where r.id=requirement and public.customer_kind()<>'locked'
    and (public.is_admin() or c.account_id=auth.uid() or (
      r.source='website' and c.account_id is null and r.created_at>now()-interval '30 days'
      and r.guest_secret_hash=public.concierge_token_hash(access_secret)
    )));
$$;

create function public.concierge_requirement_status(requirement uuid, access_secret text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.id,'reference',r.reference,'criteria',r.criteria,'status',r.status,
    'updated_at',r.updated_at,'collection_id',(
      select l.id from public.concierge_collections l where l.requirement_id=r.id
        and l.revoked_at is null and l.expires_at>now() order by l.version desc limit 1),
    'visits',coalesce((select jsonb_agg(jsonb_build_object(
      'id',a.id,'reference',v.ref_code,'status',a.status,'starts_at',case
        when a.status in ('scheduled','completed') then lower(a.slot) end
    ) order by s.created_at desc) from public.concierge_visit_selections s
      join public.appointments a on a.id=s.appointment_id join public.site_visits v on a.visit_id=v.id
      where s.requirement_id=r.id),'[]'::jsonb))
  from public.concierge_requirements r where r.id=requirement and public.concierge_can_read(requirement,access_secret)
$$;

create function public.admin_concierge_queue()
returns jsonb language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc),'[]'::jsonb) end
  from (
    select r.id,r.reference,r.status,r.source,r.criteria,r.created_at,r.updated_at,
      c.id as contact_id,c.full_name,c.phone,c.email,c.contact_via,c.verified_at
    from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
    order by r.created_at desc limit 100
  ) q
$$;

create function public.admin_verify_concierge_contact(contact uuid, checks text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() or length(trim(coalesce(checks,'')))<10 or length(checks)>500
  then raise exception 'Record how you verified this contact';end if;
  update public.concierge_contacts set verified_at=now(),verified_by=auth.uid(),updated_at=now() where id=contact;
  if not found then raise exception 'Contact unavailable';end if;
  insert into public.activity_logs(actor_id,entity_type,entity_id,action,details)
    values(auth.uid(),'concierge_contact',contact,'contact_verified',jsonb_build_object('checks',trim(checks)));
end;
$$;

create function public.admin_concierge_matches(requirement uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with r as (select criteria c from public.concierge_requirements where id=requirement and public.is_admin()),
  eligible as (
    select p.*, array_remove(array[
      case when jsonb_array_length(coalesce(c->'categories','[]'))>0 and not (c->'categories' ? p.category) then 'Different category' end,
      case when jsonb_array_length(coalesce(c->'types','[]'))>0 and not (c->'types' ? p.property_type) then 'Different property type' end,
      case when p.category='residential' and jsonb_array_length(coalesce(c->'bhk','[]'))>0
        and not coalesce(c->'bhk' ? p.bhk,false) then 'Different or unspecified configuration' end,
      case when jsonb_array_length(coalesce(c->'localities','[]'))>0 and not exists(
        select 1 from jsonb_array_elements_text(c->'localities') x where lower(trim(x))=lower(p.locality)
      ) then case when exists(select 1 from jsonb_array_elements_text(c->'flexible_localities') x
        where lower(trim(x))=lower(p.locality)) then 'Flexible nearby locality' else 'Other locality' end end,
      case when p.price<=0 or (c->>'min_price')::numeric>p.price
        or (c->>'max_price')::numeric<p.price then 'Outside budget or price unavailable' end,
      case when c ? 'min_area' and coalesce(p.carpet_area,p.builtup_area,0)<(c->>'min_area')::numeric
        then 'Area below preference or unknown' end,
      case when c ? 'furnishing' and nullif(c->>'furnishing','') is distinct from p.furnishing
        then 'Furnishing differs or is unspecified' end,
      case when c ? 'available_by' then 'Confirm availability date' end
    ],null) as reasons
    from public.properties p cross join r where p.status='published' and p.deleted_at is null
      and p.slug not like 'demo-%' and p.purpose=c->>'purpose'
  ), ranked as (
    select id,ref_code,title,locality,price,property_type,bhk,reasons,cardinality(reasons) as deviations
    from eligible order by cardinality(reasons),published_at desc nulls last,id limit 60
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)),'[]'::jsonb) from ranked
$$;

create function public.admin_publish_concierge_collection(requirement uuid, properties uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare collection uuid; version_number integer; count_stops integer;
  token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if properties is null or cardinality(properties) not between 1 and 12
    or cardinality(properties)<>(select count(distinct id) from unnest(properties) p(id))
  then raise exception 'Choose one to twelve distinct listings';end if;
  perform 1 from public.concierge_requirements where id=requirement and status not in ('closed','visit_requested') for update;
  if not found then raise exception 'This requirement cannot be curated';end if;
  perform id from public.properties where id=any(admin_publish_concierge_collection.properties) and status='published' and deleted_at is null
    and slug not like 'demo-%' order by id for share;
  get diagnostics count_stops=row_count;
  if count_stops<>cardinality(properties) then raise exception 'One or more listings are unavailable';end if;
  update public.concierge_collections set revoked_at=now() where requirement_id=requirement and revoked_at is null;
  select coalesce(max(l.version),0)+1 into version_number from public.concierge_collections l where l.requirement_id=requirement;
  insert into public.concierge_collections(requirement_id,version,token_hash,created_by)
    values(requirement,version_number,public.concierge_token_hash(token),auth.uid()) returning id into collection;
  insert into public.concierge_collection_properties(collection_id,property_id,position,snapshot_title)
    select collection,p.id,position,p.title from unnest(properties) with ordinality i(id,position)
    join public.properties p on p.id=i.id;
  update public.concierge_requirements set status='awaiting_selection',updated_at=now() where id=requirement;
  return jsonb_build_object('id',collection,'token',token,'version',version_number);
end;
$$;

create function public.admin_manage_concierge_collection(collection uuid, operation text)
returns void language plpgsql security definer set search_path='' as $$
declare requirement uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select requirement_id into strict requirement from public.concierge_collections where id=collection;
  perform 1 from public.concierge_requirements where id=requirement for update;
  if operation='record_shared' then
    update public.concierge_collections set manually_shared_at=coalesce(manually_shared_at,now())
      where id=collection and revoked_at is null and expires_at>now();
  elsif operation='revoke' then
    update public.concierge_collections set revoked_at=coalesce(revoked_at,now()) where id=collection;
    update public.concierge_requirements set status='matching',updated_at=now()
      where id=requirement and status='awaiting_selection';
  else raise exception 'Unknown collection action';end if;
end;
$$;

create function public.concierge_collection_access(collection uuid, token text, access_secret text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_collections l where l.id=collection
    and l.expires_at>now() and l.revoked_at is null and public.customer_kind()<>'locked'
    and (l.token_hash=public.concierge_token_hash(token) or public.concierge_can_read(l.requirement_id,access_secret)))
$$;

create function public.open_concierge_collection(collection uuid, token text default null, access_secret text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if not public.concierge_collection_access(collection,token,access_secret) then return null;end if;
  if not public.is_admin() then
    update public.concierge_collections set opened_at=now()
      where id=collection and opened_at is null and revoked_at is null and expires_at>now();
  end if;
  select jsonb_build_object('id',l.id,'requirement_id',r.id,'reference',r.reference,'status',r.status,'version',l.version,
    'properties',coalesce(jsonb_agg(jsonb_build_object('title',coalesce(p.title,s.snapshot_title),
      'id',p.id,'slug',p.slug,'price',p.price,'locality',p.locality,
      'property_type',p.property_type,'bhk',p.bhk,'available',p.id is not null
    ) order by s.position),'[]'::jsonb),
    'latest_visit',(select jsonb_build_object('id',a.id,'reference',v.ref_code,'status',a.status,'starts_at',
      case when a.status in ('scheduled','completed') then lower(a.slot) end)
      from public.concierge_visit_selections x join public.appointments a on a.id=x.appointment_id
      join public.site_visits v on v.id=a.visit_id where x.collection_id=l.id order by x.created_at desc limit 1))
    into result
    from public.concierge_collections l join public.concierge_requirements r on r.id=l.requirement_id
    join public.concierge_collection_properties s on s.collection_id=l.id
    left join public.properties p on p.id=s.property_id and p.status='published'
      and p.deleted_at is null and p.slug not like 'demo-%'
    where l.id=collection and l.revoked_at is null and l.expires_at>now() group by l.id,r.id;
  return result;
end;
$$;

create function public.admin_concierge_detail(requirement uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.id,'reference',r.reference,'source',r.source,'status',r.status,
    'criteria',r.criteria,'created_at',r.created_at,'updated_at',r.updated_at,'contact_id',c.id,
    'full_name',c.full_name,'phone',c.phone,'email',c.email,'verified_at',c.verified_at,'contact_via',c.contact_via,
    'collection',(select jsonb_build_object('id',l.id,'version',l.version,
      'opened_at',l.opened_at,'manually_shared_at',l.manually_shared_at,'expires_at',l.expires_at,'revoked_at',l.revoked_at)
      from public.concierge_collections l where l.requirement_id=r.id order by l.version desc limit 1),
    'visits',public.concierge_requirement_status(r.id)->'visits')
  from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
  where r.id=requirement and public.is_admin()
$$;

create function public.update_concierge_criteria(requirement uuid, criteria jsonb, access_secret text default null)
returns void language plpgsql security definer set search_path='' as $$
declare old_criteria jsonb;
begin
  if not public.concierge_can_read(requirement,access_secret) then raise exception 'Requirement unavailable';end if;
  perform public.concierge_validate_criteria(criteria);
  select r.criteria into strict old_criteria from public.concierge_requirements r
    where r.id=requirement and r.status in ('matching','awaiting_selection','follow_up') for update;
  if old_criteria is not distinct from criteria then return;end if;
  update public.concierge_collections set revoked_at=now() where requirement_id=requirement and revoked_at is null;
  update public.concierge_requirements set criteria=update_concierge_criteria.criteria,status='matching',updated_at=now()
    where id=requirement;
  insert into public.activity_logs(actor_id,entity_type,entity_id,action,details)
    values(auth.uid(),'concierge_requirement',requirement,'criteria_updated',jsonb_build_object('previous',old_criteria));
end;
$$;

revoke execute on function public.admin_concierge_detail(uuid) from public,anon;
grant execute on function public.admin_concierge_detail(uuid) to authenticated;
revoke execute on function public.update_concierge_criteria(uuid,jsonb,text) from public;
grant execute on function public.update_concierge_criteria(uuid,jsonb,text) to anon,authenticated;

create function public.my_concierge_requirements()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'reference',r.reference,'status',r.status,
    'updated_at',r.updated_at) order by r.updated_at desc),'[]'::jsonb)
  from public.concierge_requirements r join public.concierge_contacts c on c.id=r.contact_id
  where c.account_id=auth.uid() and public.customer_kind() in ('buyer','seller')
$$;

revoke execute on function public.concierge_token_hash(text),public.concierge_phone(text),
  public.concierge_validate_criteria(jsonb),public.concierge_can_read(uuid,text),
  public.concierge_collection_access(uuid,text,text) from public,anon,authenticated;

revoke execute on function public.admin_concierge_queue(),public.admin_verify_concierge_contact(uuid,text),
  public.admin_concierge_matches(uuid),public.admin_publish_concierge_collection(uuid,uuid[]),
  public.admin_manage_concierge_collection(uuid,text),public.my_concierge_requirements() from public,anon;
grant execute on function public.admin_concierge_queue(),public.admin_verify_concierge_contact(uuid,text),
  public.admin_concierge_matches(uuid),public.admin_publish_concierge_collection(uuid,uuid[]),
  public.admin_manage_concierge_collection(uuid,text),public.my_concierge_requirements() to authenticated;

revoke execute on function public.submit_concierge_requirement(jsonb,uuid,text),
  public.concierge_requirement_status(uuid,text),public.open_concierge_collection(uuid,text,text) from public;
grant execute on function public.submit_concierge_requirement(jsonb,uuid,text),
  public.concierge_requirement_status(uuid,text),public.open_concierge_collection(uuid,text,text) to anon,authenticated;
commit;
