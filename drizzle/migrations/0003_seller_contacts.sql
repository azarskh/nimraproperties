-- Private seller/owner records are independent of Supabase Auth accounts.
create table if not exists public.seller_contacts (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  full_name text not null,
  email text,
  phone text,
  alternate_phone text,
  whatsapp text,
  address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.seller_applications
  add column if not exists seller_contact_id uuid references public.seller_contacts(id) on delete restrict;
alter table public.properties
  add column if not exists seller_contact_id uuid references public.seller_contacts(id) on delete restrict;

create index if not exists seller_applications_contact_status_idx
  on public.seller_applications(seller_contact_id, status);
create index if not exists properties_seller_contact_status_idx
  on public.properties(seller_contact_id, status);

alter table public.seller_contacts enable row level security;
revoke all on public.seller_contacts from anon, authenticated;
grant select, insert, update, delete on public.seller_contacts to authenticated;
create policy "seller contacts admin only" on public.seller_contacts for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create trigger seller_contact_touch before update on public.seller_contacts
  for each row execute function public.touch_updated_at();

-- Give each existing registered seller one contact record.
insert into public.seller_contacts(auth_user_id, full_name, email, phone, alternate_phone, address)
select
  profile.user_id,
  coalesce(nullif(trim(profile.full_name), ''), nullif(trim(profile.email), ''), 'Seller'),
  nullif(trim(profile.email), ''),
  nullif(trim(profile.phone), ''),
  nullif(trim(profile.alternate_phone), ''),
  nullif(trim(profile.address), '')
from public.seller_profiles profile
where not exists (select 1 from public.user_roles role where role.user_id = profile.user_id)
on conflict (auth_user_id) do update set
  full_name = case when public.seller_contacts.full_name = '' then excluded.full_name else public.seller_contacts.full_name end,
  email = coalesce(public.seller_contacts.email, excluded.email),
  phone = coalesce(public.seller_contacts.phone, excluded.phone),
  alternate_phone = coalesce(public.seller_contacts.alternate_phone, excluded.alternate_phone),
  address = coalesce(public.seller_contacts.address, excluded.address);

-- Backfill applications and properties to a reusable contact, matching an Auth seller first,
-- then existing email/phone details. This does not create any Auth user or password.
do $$
declare
  v_row record;
  v_contact_id uuid;
begin
  for v_row in
    select application.id,
      case when exists (select 1 from public.user_roles role where role.user_id = application.owner_user_id)
        then null else application.owner_user_id end as owner_user_id,
      application.owner_name, application.owner_email, application.owner_phone, application.owner_whatsapp
    from public.seller_applications application
    where seller_contact_id is null
  loop
    v_contact_id := null;
    select contact.id into v_contact_id
    from public.seller_contacts contact
    where (v_row.owner_user_id is not null and contact.auth_user_id = v_row.owner_user_id)
       or (v_row.owner_email is not null and lower(contact.email) = lower(v_row.owner_email))
       or (v_row.owner_phone is not null and contact.phone = v_row.owner_phone)
    order by case
      when v_row.owner_user_id is not null and contact.auth_user_id = v_row.owner_user_id then 0
      when v_row.owner_email is not null and lower(contact.email) = lower(v_row.owner_email) then 1
      else 2
    end, contact.created_at
    limit 1;
    if v_contact_id is null then
      insert into public.seller_contacts(auth_user_id, full_name, email, phone, whatsapp)
      values (v_row.owner_user_id, coalesce(nullif(trim(v_row.owner_name), ''), 'Seller'),
        nullif(trim(v_row.owner_email), ''), nullif(trim(v_row.owner_phone), ''),
        nullif(trim(v_row.owner_whatsapp), ''))
      on conflict (auth_user_id) do update set updated_at = now()
      returning id into v_contact_id;
    end if;
    update public.seller_applications set seller_contact_id = v_contact_id where id = v_row.id;
  end loop;

  for v_row in
    select property.id, property.application_id,
      case when exists (select 1 from public.user_roles role where role.user_id = property.seller_user_id)
        then null else property.seller_user_id end as seller_user_id,
      property.owner_name, property.owner_email, property.owner_phone
    from public.properties property
    where property.seller_contact_id is null
  loop
    v_contact_id := null;
    if v_row.application_id is not null then
      select application.seller_contact_id into v_contact_id
      from public.seller_applications application where application.id = v_row.application_id;
    end if;
    if v_contact_id is null then
      select contact.id into v_contact_id
      from public.seller_contacts contact
      where (v_row.seller_user_id is not null and contact.auth_user_id = v_row.seller_user_id)
         or (v_row.owner_email is not null and lower(contact.email) = lower(v_row.owner_email))
         or (v_row.owner_phone is not null and contact.phone = v_row.owner_phone)
      order by case
        when v_row.seller_user_id is not null and contact.auth_user_id = v_row.seller_user_id then 0
        when v_row.owner_email is not null and lower(contact.email) = lower(v_row.owner_email) then 1
        else 2
      end, contact.created_at
      limit 1;
    end if;
    if v_contact_id is null then
      insert into public.seller_contacts(auth_user_id, full_name, email, phone)
      values (v_row.seller_user_id, coalesce(nullif(trim(v_row.owner_name), ''), 'Seller'),
        nullif(trim(v_row.owner_email), ''), nullif(trim(v_row.owner_phone), ''))
      on conflict (auth_user_id) do update set updated_at = now()
      returning id into v_contact_id;
    end if;
    update public.properties set seller_contact_id = v_contact_id where id = v_row.id;
  end loop;
end $$;

alter table public.seller_applications alter column seller_contact_id set not null;
alter table public.properties alter column seller_contact_id set not null;

-- Seller submissions create/update their private contact record and link it to the application.
create or replace function public.submit_seller_application(_data jsonb)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_address text;
  v_active integer;
  v_id uuid;
  v_contact_id uuid;
begin
  if v_user is null then raise exception 'authentication_required'; end if;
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
  select count(*) into v_active from (
    select id from public.seller_applications where owner_user_id = v_user and status in ('pending_review','under_verification','changes_requested','awaiting_payment','ready_to_publish')
    union all
    select id from public.properties where seller_user_id = v_user and status in ('draft','published')
  ) active_listings;
  if v_active >= 2 then raise exception 'seller_listing_limit_reached'; end if;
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
revoke all on function public.submit_seller_application(jsonb) from public, anon;
grant execute on function public.submit_seller_application(jsonb) to authenticated;

-- Admin-only directory used by the Sellers module; records without Auth remain contacts only.
create or replace function public.admin_seller_contacts()
returns table (
  id uuid, auth_user_id uuid, email text, full_name text, phone text,
  alternate_phone text, address text, must_change_password boolean,
  created_at timestamptz, listing_count bigint
)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_required'; end if;
  return query
  select contact.id, contact.auth_user_id, contact.email, contact.full_name, contact.phone,
    contact.alternate_phone, contact.address,
    coalesce(profile.must_change_password, false), contact.created_at,
    ((select count(*) from public.seller_applications application
      where application.seller_contact_id = contact.id)
     + (select count(*) from public.properties property
      where property.seller_contact_id = contact.id and property.application_id is null))::bigint
  from public.seller_contacts contact
  left join public.seller_profiles profile on profile.user_id = contact.auth_user_id
  where contact.auth_user_id is null or not exists (
    select 1 from public.user_roles role where role.user_id = contact.auth_user_id
  )
  order by contact.created_at desc;
end $$;
revoke all on function public.admin_seller_contacts() from public, anon;
grant execute on function public.admin_seller_contacts() to authenticated;

create or replace function public.admin_seller_counts()
returns table (seller_count bigint, listing_count bigint, pending_count bigint, enquiry_count bigint, interest_count bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_required'; end if;
  return query select
    (select count(*) from public.seller_contacts contact
      where contact.auth_user_id is null or not exists (
        select 1 from public.user_roles role where role.user_id = contact.auth_user_id
      )),
    (select count(*) from public.properties),
    (select count(*) from public.seller_applications where status in ('pending_review','under_verification','changes_requested','ready_to_publish')),
    (select count(*) from public.enquiries where kind = 'enquiry'),
    (select count(*) from public.enquiries where kind = 'interest');
end $$;
revoke all on function public.admin_seller_counts() from public, anon;
grant execute on function public.admin_seller_counts() to authenticated;
