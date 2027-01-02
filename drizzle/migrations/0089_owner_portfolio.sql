begin;

-- Preserve the existing application contract without the former two-property limit.
create or replace function public.submit_seller_application(_data jsonb)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_address text;
  v_id uuid;
  v_contact_id uuid;
begin
  if public.customer_kind() is distinct from 'seller' then
    raise exception 'Owner account required';
  end if;
  if jsonb_typeof(_data) <> 'object' then raise exception 'invalid_submission'; end if;
  if coalesce(length(trim(_data->>'title')), 0) < 3 then raise exception 'invalid_title'; end if;
  if coalesce(length(trim(_data->>'owner_name')), 0) < 2 then raise exception 'invalid_owner_name'; end if;
  if coalesce(length(regexp_replace(coalesce(_data->>'owner_phone',''), '\D','','g')),0) < 10 then raise exception 'invalid_owner_phone'; end if;
  if jsonb_typeof(coalesce(_data->'photo_paths','[]'::jsonb)) <> 'array' then raise exception 'invalid_photos'; end if;
  if jsonb_array_length(coalesce(_data->'photo_paths','[]'::jsonb)) > 8 then raise exception 'too_many_photos'; end if;
  if exists (select 1 from jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb)) p where split_part(p, '/', 1) <> v_user::text) then
    raise exception 'invalid_photo_path';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 726381));
  select auth_user.email, profile.address into v_email, v_address
  from auth.users auth_user
  left join public.seller_profiles profile on profile.user_id = auth_user.id
  where auth_user.id = v_user;
  if coalesce(_data->>'status','pending_review') <> 'pending_review' then raise exception 'invalid_submission_status'; end if;

  insert into public.seller_contacts(auth_user_id, full_name, email, phone, address)
  values (v_user, trim(_data->>'owner_name'), coalesce(v_email, nullif(_data->>'owner_email','')), trim(_data->>'owner_phone'), v_address)
  on conflict (auth_user_id) do update set
    full_name = excluded.full_name,
    email = excluded.email,
    phone = excluded.phone,
    address = coalesce(excluded.address, public.seller_contacts.address),
    updated_at = now()
  returning id into v_contact_id;

  insert into public.seller_applications (
    owner_user_id,seller_contact_id,title,category,purpose,property_type,locality,city,expected_price,details,photo_paths,owner_name,owner_phone,owner_email,owner_whatsapp,status
  ) values (
    v_user,v_contact_id,trim(_data->>'title'),coalesce(_data->>'category','residential'),coalesce(_data->>'purpose','sell'),coalesce(_data->>'property_type','Apartment'),
    trim(coalesce(_data->>'locality','')),coalesce(nullif(trim(_data->>'city'),''),'Pune'),nullif(_data->>'expected_price','')::numeric,
    coalesce(_data->'details','{}'::jsonb),array(select jsonb_array_elements_text(coalesce(_data->'photo_paths','[]'::jsonb))),
    trim(_data->>'owner_name'),trim(_data->>'owner_phone'),coalesce(v_email,nullif(_data->>'owner_email','')),
    nullif(_data->>'owner_whatsapp',''),'pending_review'
  ) returning id into v_id;

  insert into public.seller_profiles(user_id,email,full_name,phone)
  values (v_user,coalesce(v_email,''),trim(_data->>'owner_name'),trim(_data->>'owner_phone'))
  on conflict(user_id) do update set email=excluded.email,
    full_name=case when public.seller_profiles.full_name='' then excluded.full_name else public.seller_profiles.full_name end,
    phone=case when public.seller_profiles.phone='' then excluded.phone else public.seller_profiles.phone end;
  return v_id;
end $$;


-- Keep each property's access instructions. Only timing preferences are shared.
create function public.save_owner_availability_bulk(targets jsonb, schedule jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare target record; listing public.properties; saved public.properties; entry record; exception_date text;
begin
  if public.customer_kind() is distinct from 'seller' then
    raise exception 'Owner account required' using errcode='42501';
  end if;
  if jsonb_typeof(targets) is distinct from 'array' or jsonb_typeof(schedule) is distinct from 'object'
    or pg_column_size(schedule)>24000 then raise exception 'Invalid availability';end if;
  if jsonb_array_length(targets) not between 1 and 100
    or (select count(distinct t->>'id') from jsonb_array_elements(targets) t)<>jsonb_array_length(targets)
    or jsonb_typeof(schedule->'days') is distinct from 'object'
    or jsonb_typeof(schedule->'dates') is distinct from 'array'
    or coalesce(schedule->>'duration','') !~ '^(|[1-9][0-9]{0,3})$'
  then raise exception 'Invalid availability';end if;
  if nullif(schedule->>'duration','')::int>1440 or jsonb_array_length(schedule->'dates')>366
  then raise exception 'Invalid availability';end if;
  for entry in select * from jsonb_each(schedule->'days') loop
    if entry.key not in ('Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday')
      or jsonb_typeof(entry.value) is distinct from 'array'
    then raise exception 'Invalid availability';end if;
    if jsonb_array_length(entry.value)>24 or exists (
      select 1 from jsonb_array_elements_text(entry.value) t where t is null or t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
    ) then raise exception 'Invalid availability';end if;
  end loop;
  for exception_date in select jsonb_array_elements_text(schedule->'dates') loop
    if exception_date is null or exception_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    then raise exception 'Invalid unavailable date';end if;
    perform exception_date::date;
  end loop;
  for target in select x.id,x.version from jsonb_to_recordset(targets) as x(id uuid,version timestamptz) order by x.id loop
    select * into listing from public.properties
      where id=target.id and seller_user_id=auth.uid() and deleted_at is null
        and updated_at=target.version for update;
    if not found then raise exception 'Listing unavailable or changed';end if;
    perform public.save_availability(listing.id,
      coalesce(listing.visit_availability,'{}'::jsonb) ||
        jsonb_build_object('days',schedule->'days','dates',schedule->'dates','duration',schedule->'duration'),
      listing.updated_at);
    if listing.status='draft' then
      select * into strict saved from public.properties where id=listing.id;
      -- Availability is an operational preference, but a stale review form must refresh.
      update public.concierge_listing_reviews r
        set content_hash=public.concierge_listing_hash(saved),
            snapshot=public.concierge_listing_snapshot(saved),
            content_revision=r.content_revision+1
        where r.property_id=saved.id and r.owner_contact_id=saved.seller_contact_id and r.revoked_at is null
          and r.content_hash=public.concierge_listing_hash(listing);
    end if;
  end loop;
end;
$$;
revoke all on function public.save_owner_availability_bulk(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.save_owner_availability_bulk(jsonb,jsonb) to authenticated;


create function public.owner_portfolio_activity() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_object_agg(p.id::text,jsonb_build_object(
    'views',(select count(*) from public.property_events e where e.property_id=p.id and e.action='view'),
    'completed_visits',(select count(*) from public.concierge_stop_outcomes s join public.appointments a on a.id=s.appointment_id
      where s.property_id=p.id and s.outcome='visited' and a.status='completed')
  )), '{}'::jsonb)
  from public.properties p where public.customer_kind()='seller' and p.seller_user_id=auth.uid() and p.deleted_at is null
$$;
revoke all on function public.owner_portfolio_activity() from public,anon,authenticated;
grant execute on function public.owner_portfolio_activity() to authenticated;


-- Resolve a draft review through the signed-in portfolio without disclosing its bearer token.
create function public.my_current_property_review(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',r.id,'status',r.status,
    'available',r.expires_at>now() and r.content_hash=public.concierge_listing_hash(p)
      and r.media_hash=public.concierge_review_media_hash(p.id) and r.owner_contact_id=p.seller_contact_id)
  from public.properties p join public.concierge_listing_reviews r on r.property_id=p.id
  where p.id=property and p.seller_user_id=auth.uid() and public.customer_kind()='seller'
    and p.status='draft' and p.deleted_at is null and r.revoked_at is null
  order by r.version desc limit 1
$$;
revoke all on function public.my_current_property_review(uuid) from public,anon,authenticated;
grant execute on function public.my_current_property_review(uuid) to authenticated;

commit;
