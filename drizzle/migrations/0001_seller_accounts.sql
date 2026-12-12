-- Add seller ownership and account support without replacing existing tables.
create table if not exists public.seller_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text not null default '',
  alternate_phone text,
  address text,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.seller_applications add column if not exists owner_user_id uuid references auth.users(id) on delete set null;
alter table public.properties add column if not exists seller_user_id uuid references auth.users(id) on delete set null;
create index if not exists seller_applications_owner_status_idx on public.seller_applications(owner_user_id, status);
create index if not exists properties_seller_status_idx on public.properties(seller_user_id, status);

-- Do not grant administrator access solely because a public signup used a known email.
-- The owner account will be created through Supabase Auth and granted the role explicitly.
drop trigger if exists on_auth_user_created_owner on auth.users;
drop function if exists public.grant_owner_admin();

alter table public.seller_profiles enable row level security;
grant select on public.seller_profiles to authenticated;
grant update (full_name, phone, alternate_phone, address) on public.seller_profiles to authenticated;
create policy "seller profile self or admin read" on public.seller_profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy "seller profile self update" on public.seller_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "seller profile admin all" on public.seller_profiles for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create or replace function public.handle_auth_user_seller_profile()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if lower(coalesce(new.email, '')) = 'nimra.properties09@gmail.com' then return new; end if;
  insert into public.seller_profiles(user_id, email, full_name, phone)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data->>'full_name', ''), coalesce(new.raw_user_meta_data->>'phone', ''))
  on conflict (user_id) do update set email = excluded.email,
    full_name = case when public.seller_profiles.full_name = '' then excluded.full_name else public.seller_profiles.full_name end,
    phone = case when public.seller_profiles.phone = '' then excluded.phone else public.seller_profiles.phone end;
  return new;
end $$;
drop trigger if exists on_auth_user_created_seller_profile on auth.users;
create trigger on_auth_user_created_seller_profile after insert on auth.users
  for each row execute function public.handle_auth_user_seller_profile();

create or replace function public.sync_seller_profile_email()
returns trigger language plpgsql security definer set search_path = public, auth as $$
begin
  if new.email is distinct from old.email then
    update public.seller_profiles set email = coalesce(new.email, ''), updated_at = now() where user_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated after update of email on auth.users
  for each row execute function public.sync_seller_profile_email();

create or replace function public.touch_seller_profile()
returns trigger language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists seller_profile_touch on public.seller_profiles;
create trigger seller_profile_touch before update on public.seller_profiles for each row execute function public.touch_seller_profile();

-- Keep existing guest applications readable to admins; new account-bound applications
-- are inserted only through the secure, limit-checking RPC below.
drop policy if exists "apps public insert" on public.seller_applications;
create policy "seller applications own read" on public.seller_applications for select to authenticated
  using (owner_user_id = auth.uid() or public.is_admin());
revoke insert, update, delete on public.seller_applications from anon, authenticated;
grant update (title, category, purpose, property_type, locality, city, expected_price, details, photo_paths, owner_name, owner_phone, owner_email, owner_whatsapp)
  on public.seller_applications to authenticated;
grant update (status, admin_notes, property_id) on public.seller_applications to authenticated;
create policy "seller applications own edit" on public.seller_applications for update to authenticated
  using (owner_user_id = auth.uid() and status in ('changes_requested','pending_review') and property_id is null)
  with check (owner_user_id = auth.uid() and status in ('changes_requested','pending_review') and property_id is null);
grant insert, update, delete on public.seller_applications to service_role;

drop policy if exists "properties public read published" on public.properties;
create policy "properties public read published or seller own" on public.properties for select to anon, authenticated
  using (status = 'published' or public.is_admin() or seller_user_id = auth.uid());

-- Seller images stay in the existing public property-photos bucket, but uploads are
-- limited to a folder named for the authenticated seller's user ID.
create policy "seller property photo insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'property-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "seller property photo update" on storage.objects for update to authenticated
  using (bucket_id = 'property-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'property-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "seller property photo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'property-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create or replace function public.submit_seller_application(_data jsonb)
returns uuid language plpgsql security definer set search_path = public, auth as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_active integer;
  v_id uuid;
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
  select email into v_email from auth.users where id = v_user;
  select count(*) into v_active from (
    select id from public.seller_applications where owner_user_id = v_user and status in ('pending_review','under_verification','changes_requested','awaiting_payment','ready_to_publish')
    union all
    select id from public.properties where seller_user_id = v_user and status in ('draft','published')
  ) active_listings;
  if v_active >= 2 then raise exception 'seller_listing_limit_reached'; end if;
  if coalesce(_data->>'status','pending_review') <> 'pending_review' then raise exception 'invalid_submission_status'; end if;
  insert into public.seller_applications (
    owner_user_id,title,category,purpose,property_type,locality,city,expected_price,details,photo_paths,owner_name,owner_phone,owner_email,owner_whatsapp,status
  ) values (
    v_user,trim(_data->>'title'),coalesce(_data->>'category','residential'),coalesce(_data->>'purpose','sell'),coalesce(_data->>'property_type','Apartment'),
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

create or replace function public.complete_seller_password_change()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  update public.seller_profiles set must_change_password = false where user_id = auth.uid();
end $$;
revoke all on function public.complete_seller_password_change() from public, anon;
grant execute on function public.complete_seller_password_change() to authenticated;

create or replace function public.admin_seller_counts()
returns table (seller_count bigint, listing_count bigint, pending_count bigint, enquiry_count bigint, interest_count bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_required'; end if;
  return query select
    (select count(*) from public.seller_profiles),
    (select count(*) from public.properties),
    (select count(*) from public.seller_applications where status in ('pending_review','under_verification','changes_requested','ready_to_publish')),
    (select count(*) from public.enquiries where kind = 'enquiry'),
    (select count(*) from public.enquiries where kind = 'interest');
end $$;
revoke all on function public.admin_seller_counts() from public, anon;
grant execute on function public.admin_seller_counts() to authenticated;

create or replace function public.admin_sellers()
returns table (user_id uuid,email text,full_name text,phone text,alternate_phone text,address text,must_change_password boolean,created_at timestamptz,listing_count bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'admin_required'; end if;
  return query select s.user_id,s.email,s.full_name,s.phone,s.alternate_phone,s.address,s.must_change_password,s.created_at,
    (select count(*) from public.seller_applications a where a.owner_user_id=s.user_id)
    + (select count(*) from public.properties p where p.seller_user_id=s.user_id and p.application_id is null)
  from public.seller_profiles s order by s.created_at desc;
end $$;
revoke all on function public.admin_sellers() from public, anon;
grant execute on function public.admin_sellers() to authenticated;

