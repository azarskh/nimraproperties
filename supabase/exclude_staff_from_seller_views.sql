-- Exclude administrative/staff accounts from seller lists and seller counts.
-- Existing seller_profiles rows and the database schema remain unchanged.
begin;

create or replace function public.admin_seller_counts()
returns table(
  seller_count bigint,
  listing_count bigint,
  pending_count bigint,
  enquiry_count bigint,
  interest_count bigint
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then
    raise exception 'admin_required';
  end if;

  return query
  select
    (
      select count(*)
      from public.seller_profiles as seller
      where not exists (
        select 1
        from public.user_roles as user_role
        where user_role.user_id = seller.user_id
      )
    ),
    (select count(*) from public.properties),
    (
      select count(*)
      from public.seller_applications
      where status in (
        'pending_review',
        'under_verification',
        'changes_requested',
        'ready_to_publish'
      )
    ),
    (select count(*) from public.enquiries where kind = 'enquiry'),
    (select count(*) from public.enquiries where kind = 'interest');
end
$function$;

create or replace function public.admin_sellers()
returns table(
  user_id uuid,
  email text,
  full_name text,
  phone text,
  alternate_phone text,
  address text,
  must_change_password boolean,
  created_at timestamp with time zone,
  listing_count bigint
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then
    raise exception 'admin_required';
  end if;

  return query
  select
    seller.user_id,
    seller.email,
    seller.full_name,
    seller.phone,
    seller.alternate_phone,
    seller.address,
    seller.must_change_password,
    seller.created_at,
    (
      select count(*)
      from public.seller_applications as app
      where app.owner_user_id = seller.user_id
    ) + (
      select count(*)
      from public.properties as prop
      where prop.seller_user_id = seller.user_id
        and prop.application_id is null
    )
  from public.seller_profiles as seller
  where not exists (
    select 1
    from public.user_roles as user_role
    where user_role.user_id = seller.user_id
  )
  order by seller.created_at desc;
end
$function$;

commit;

