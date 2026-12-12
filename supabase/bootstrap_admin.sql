-- Run once in the Supabase SQL Editor after creating the owner user in
-- Authentication > Users. This grants the existing admin role; it does not
-- create a user or modify any password.
insert into public.user_roles (user_id, role)
select id, 'admin'::public.app_role
from auth.users
where lower(email) = 'nimra.properties09@gmail.com'
on conflict (user_id, role) do nothing;

