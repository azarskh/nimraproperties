-- Run in the Supabase SQL Editor after creating the shared admin user in
-- Authentication > Users. This names the account and grants the admin role;
-- it does not create users or modify passwords.
begin;

do $$
declare
  shared_admin_id uuid;
begin
  select id
  into shared_admin_id
  from auth.users
  where lower(email) = 'azarshaikh48@gmail.com';

  if shared_admin_id is null then
    raise exception 'Create the shared admin user before running this script.';
  end if;

  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
    || jsonb_build_object('full_name', 'Nimra Admin')
  where id = shared_admin_id;

  delete from public.user_roles
  where role = 'admin'::public.app_role
    and user_id <> shared_admin_id;

  insert into public.user_roles (user_id, role)
  values (shared_admin_id, 'admin'::public.app_role)
  on conflict (user_id, role) do nothing;
end
$$;

commit;

