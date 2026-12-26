begin;
alter table public.properties
 add column listing_terms jsonb not null default '{}',
 add column private_pricing jsonb not null default '{}',
 add column visit_availability jsonb not null default '{}',
 add constraint public_terms_keys check (jsonb_typeof(listing_terms)='object' and
 (listing_terms - array['maintenance_frequency','maintenance_included','agreement_months','lock_months','lease_frequency','plot_area','plot_unit'])='{}');
grant select(listing_terms) on public.properties to anon;

create table public.buyer_profiles(
 user_id uuid primary key references auth.users on delete cascade,
 full_name text not null check(length(trim(full_name)) between 2 and 100),
 phone text not null check(length(phone) between 10 and 24),
 email text not null,
 must_change_password boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.buyer_favourites(
 buyer_id uuid references public.buyer_profiles on delete cascade,
 property_id uuid references public.properties on delete cascade,
 created_at timestamptz not null default now(),
 primary key(buyer_id,property_id)
);
alter table public.enquiries add column buyer_id uuid references public.buyer_profiles on delete set null,
 add column property_ref text;
create index enquiries_buyer on public.enquiries(buyer_id,created_at desc);
-- Existing leads retain their property_id. Staff resolve legacy references from that link.

-- New accounts choose only a customer profile. Never infer staff access from metadata.
create function public.new_buyer_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.raw_user_meta_data->>'account_kind'='buyer' then
 insert into public.buyer_profiles(user_id,email,full_name,phone)
 values(new.id,new.email,trim(new.raw_user_meta_data->>'full_name'),trim(new.raw_user_meta_data->>'phone'));
 end if;
 return new;
end $$;
create trigger create_buyer_first after insert on auth.users for each row execute function public.new_buyer_profile();
create function public.exclude_buyer_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.buyer_profiles where user_id=new.user_id) then return null; end if;
 return new;
end $$;
create trigger customer_kind before insert on public.seller_profiles for each row execute function public.exclude_buyer_profile();

-- Reset requests can only be opened by the service client after staff verification.
create table public.password_resets(
 id uuid primary key default gen_random_uuid(), target uuid not null references auth.users on delete cascade,
 verified_by uuid not null, verified_at timestamptz default now(), state text not null default 'issuing' check(state in('issuing','locked','complete'))
);
create unique index one_reset_issuing on public.password_resets(target) where state='issuing';
alter table public.password_resets enable row level security;
revoke all on public.password_resets from public,anon,authenticated;
grant select,insert,update on public.password_resets to service_role;
create function public.check_reset_target() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.user_roles where user_id=new.target)
 or not exists(select from public.user_roles where user_id=new.verified_by and role='admin')
 or not(exists(select from public.buyer_profiles where user_id=new.target) or exists(select from public.seller_profiles where user_id=new.target))
 then raise exception 'Invalid administrator or customer'; end if;
 return new;
end $$;
create trigger validate_reset before insert on public.password_resets for each row execute function public.check_reset_target();
create function public.on_customer_credentials() returns trigger language plpgsql security definer set search_path='' as $$
declare issuing boolean;
begin
 if new.email is distinct from old.email then update public.buyer_profiles set email=new.email where user_id=new.id; end if;
 if new.encrypted_password is distinct from old.encrypted_password then
 select exists(select from public.password_resets where target=new.id and state='issuing') into issuing;
 update public.buyer_profiles set must_change_password=issuing where user_id=new.id;
 update public.seller_profiles set must_change_password=issuing where user_id=new.id;
 if issuing then update public.password_resets set state='locked' where target=new.id and state='issuing';
 else update public.password_resets set state='complete' where target=new.id and state='locked'; end if;
 end if;
 return new;
end $$;
create trigger customer_credentials after update of encrypted_password,email on auth.users for each row execute function public.on_customer_credentials();
revoke execute on function public.complete_seller_password_change() from authenticated,public,anon;
create function public.customer_kind() returns text language sql stable security definer set search_path='' as $$
 select case when public.is_admin() then 'admin'
 when exists(select from public.password_resets where target=auth.uid() and state='issuing') then 'locked'
 when exists(select from public.buyer_profiles where user_id=auth.uid() and must_change_password)
 or exists(select from public.seller_profiles where user_id=auth.uid() and must_change_password) then 'locked'
 when exists(select from public.buyer_profiles where user_id=auth.uid()) then 'buyer'
 when exists(select from public.seller_profiles where user_id=auth.uid()) then 'seller' else 'guest' end
$$;
alter table public.buyer_profiles enable row level security;
alter table public.buyer_favourites enable row level security;
revoke all on public.buyer_profiles,public.buyer_favourites from public,anon,authenticated;
grant select,update(full_name,phone) on public.buyer_profiles to authenticated;
grant select,insert(buyer_id,property_id),delete on public.buyer_favourites to authenticated;
create policy buyer_profile_read on public.buyer_profiles for select to authenticated using(public.is_admin() or (user_id=auth.uid() and public.customer_kind()='buyer'));
create policy buyer_profile_edit on public.buyer_profiles for update to authenticated using(user_id=auth.uid() and public.customer_kind()='buyer') with check(user_id=auth.uid());
create function public.listing_visible(pid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.properties where id=pid and status='published' and deleted_at is null)
$$;
create policy saved_read on public.buyer_favourites for select to authenticated using(buyer_id=auth.uid() and public.customer_kind()='buyer');
create policy saved_insert on public.buyer_favourites for insert to authenticated with check(buyer_id=auth.uid() and public.customer_kind()='buyer' and public.listing_visible(property_id));
create policy saved_remove on public.buyer_favourites for delete to authenticated using(buyer_id=auth.uid() and public.customer_kind()='buyer');
create policy seller_profile_gate on public.seller_profiles as restrictive for all to authenticated using(public.customer_kind() in ('seller','admin'));
create policy application_gate on public.seller_applications as restrictive for all to authenticated using(public.customer_kind() in ('seller','admin'));
create policy file_gate on storage.objects as restrictive for all to authenticated using(bucket_id not in('property-photos','application-uploads') or public.customer_kind() in ('seller','admin'));
create function public.seller_submission_gate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not public.is_admin() and (public.customer_kind()<>'seller' or new.owner_user_id is distinct from auth.uid() or new.status<>'pending_review') then raise exception 'Seller account required'; end if;
 return new;
end $$;
create trigger seller_submission_gate before insert on public.seller_applications for each row execute function public.seller_submission_gate();

-- Staff retain full row access. Owners see a limited projection without negotiated_price.
create policy staff_listing_row on public.properties as restrictive for select to authenticated using(public.is_admin());
create function public.my_listings() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
 select id,ref_code,title,slug,status,interest_count,application_id,photos,category,purpose,property_type,locality,city,price,description,bhk,carpet_area,address,builtup_area,price_negotiable,maintenance,deposit,listing_terms,private_pricing,visit_availability,updated_at
 from public.properties where seller_user_id=auth.uid() and public.customer_kind()='seller' and deleted_at is null order by created_at desc) t
$$;
create function public.save_availability(pid uuid, slots jsonb, version timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin
 if jsonb_typeof(slots)<>'object' or pg_column_size(slots)>24000 then raise exception 'Invalid availability'; end if;
 update public.properties set visit_availability=slots where id=pid and updated_at=version and deleted_at is null and (public.is_admin() or (seller_user_id=auth.uid() and public.customer_kind()='seller'));
 if not found then raise exception 'Listing unavailable or changed'; end if;
end $$;
create function public.assign_lead() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.customer_kind()='locked' then raise exception 'Change password first'; end if;
 new.buyer_id=case when public.customer_kind()='buyer' then auth.uid() end;
 new.property_ref=null;
 if new.property_id is not null then
 select ref_code into new.property_ref from public.properties where id=new.property_id and status='published' and deleted_at is null;
 if new.property_ref is null then raise exception 'Listing unavailable'; end if;
 elsif new.kind='interest' then raise exception 'Property required'; end if;
 return new;
end $$;
create trigger assign_lead before insert on public.enquiries for each row execute function public.assign_lead();
create function public.my_enquiries() returns table(id uuid,property_ref text,title text,kind text,status text,message text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select e.id,e.property_ref,p.title,e.kind,e.status,e.message,e.created_at from public.enquiries e left join public.properties p on p.id=e.property_id and p.status='published'
 where e.buyer_id=auth.uid() and public.customer_kind()='buyer' order by e.created_at desc
$$;
revoke execute on function public.my_listings(),public.save_availability(uuid,jsonb,timestamptz),public.my_enquiries(),public.customer_kind(),public.listing_visible(uuid) from public,anon;
grant execute on function public.my_listings(),public.save_availability(uuid,jsonb,timestamptz),public.my_enquiries(),public.customer_kind(),public.listing_visible(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
