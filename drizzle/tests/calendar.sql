-- Run after 0009 in an isolated test database. No test fixtures persist.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
('10000000-0000-4000-9000-000000000081','nimra-qa81@example.invalid','{"full_name":"QA buyer","phone":"9000000001","account_kind":"buyer"}'),
('10000000-0000-4000-9000-000000000082','nimra-qa82@example.invalid','{"full_name":"QA seller","phone":"9000000002"}');
insert into public.seller_contacts(id,auth_user_id,full_name) values('10000000-0000-4000-9000-000000000083','10000000-0000-4000-9000-000000000082','QA seller');
insert into public.properties(id,seller_contact_id,seller_user_id,title,slug,property_type,price,negotiated_price,private_pricing,listing_terms,status) values
('10000000-0000-4000-9000-000000000084','10000000-0000-4000-9000-000000000083','10000000-0000-4000-9000-000000000082','QA listing','nimra-qa84','Plot',100,80,'{"minimum":70}','{"plot_unit":"Acre","plot_area":2}','published');
update public.properties set locality='Pune' where slug='nimra-qa84';
insert into auth.users(id,email) values('10000000-0000-4000-9000-000000000085','qa-reviewer@example.invalid');
insert into public.user_roles(user_id,role) values('10000000-0000-4000-9000-000000000085','admin');
insert into auth.users(id,email,raw_user_meta_data) values('10000000-0000-4000-9000-000000000086','qa-other@example.invalid','{"full_name":"QA Other","phone":"9000000003"}');
set local role authenticated;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000081';
insert into public.site_visits(property_id,name,phone,requested_date) values('10000000-0000-4000-9000-000000000084','QA buyer','9000000001',current_date+7);
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000086';
do $$begin if public.calendar_items()<>'[]' then raise exception 'other seller can read';end if;end$$;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000085';
select public.calendar_action(public.calendar_items()->0 || '{"action":"propose","start":"2099-03-01T11:00","minutes":30}'::jsonb);
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000081';
select public.calendar_action(public.calendar_items()->0 || '{"action":"confirm"}'::jsonb);
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000085';
do $$begin
 begin perform public.calendar_action(public.calendar_items()->0 || '{"action":"schedule"}'::jsonb);
 raise exception 'scheduled without seller';exception when check_violation then null;end;
end$$;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000082';
select public.calendar_action(public.calendar_items()->0 || '{"action":"confirm"}'::jsonb);
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000085';
select public.calendar_action(public.calendar_items()->0 || '{"action":"schedule"}'::jsonb);
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000082';
select public.calendar_action('{"action":"shoot","note":"QA photography request"}');
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000085';
do $$begin
 begin perform public.calendar_action(public.calendar_items()->0 || '{"action":"propose","start":"2099-03-01T11:15","minutes":60}'::jsonb);
 raise exception 'overlap';exception when others then if sqlerrm<>'Schedule conflict' then raise;end if;end;
end$$;
rollback;
