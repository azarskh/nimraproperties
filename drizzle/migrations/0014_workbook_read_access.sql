-- Only the server may read the workbook projection. No changes to browser roles or RLS.
begin;
grant select (user_id) on public.user_roles to service_role;
grant select (user_id,full_name,phone,email,created_at) on public.seller_profiles to service_role;
grant select (user_id,full_name,phone,email,created_at) on public.buyer_profiles to service_role;
grant select (id,auth_user_id,full_name,phone,email,created_at) on public.seller_contacts to service_role;
grant select (id,ref_code,title,seller_user_id,seller_contact_id,property_type,purpose,locality,price,status,created_at) on public.properties to service_role;
grant select (id,ref_code,property_id,title,owner_user_id,seller_contact_id,owner_name,owner_phone,owner_email,property_type,purpose,locality,expected_price,status,created_at) on public.seller_applications to service_role;
grant select (id,ref_code,buyer_id,name,phone,email,kind,property_id,property_ref,status,message,notes,created_at) on public.enquiries to service_role;
grant select (id,kind,visit_id,shoot_id,property_id,buyer,seller,status,slot,preferences,notes,created_at) on public.appointments to service_role;
grant select (id,ref_code,name,phone,email) on public.site_visits to service_role;
grant select (id,ref_code,application_id,contact_name,contact_phone,charge,payment_status) on public.photo_shoots to service_role;
commit;
