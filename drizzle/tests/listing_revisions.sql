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
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000086';
do $$begin
 if public.my_listings()<>'[]' then raise exception 'seller read another listing';end if;
 begin
 perform public.save_revision('10000000-0000-4000-9000-000000000084',null,now(),'{}',true,false);
 raise exception 'seller edited another listing';
 exception when no_data_found then null;end;
end$$;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000081';
insert into public.buyer_favourites(buyer_id,property_id) values(auth.uid(),'10000000-0000-4000-9000-000000000084');
insert into public.enquiries(property_id,name,phone,kind) values('10000000-0000-4000-9000-000000000084','Test','9000000001','interest'),('10000000-0000-4000-9000-000000000084','Test','9000000002','interest');
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000082';
do $$
declare p jsonb:=public.my_listings()->0; pid uuid:=(p->>'id')::uuid; t timestamptz:=(p->>'updated_at')::timestamptz;
 d jsonb:=p||'{"price":125,"builtup_area":950,"carpet_area":800,"slug":"bad","status":"draft"}'::jsonb;
begin
 begin
 perform public.save_revision(pid,null,t,d||'{"builtup_area":700}',true,false);
 raise exception 'bad area accepted';
 exception when others then if sqlerrm<>'Invalid property details' then raise;end if;end;
 perform public.save_revision(pid,null,t,d,false,false);
 perform public.save_revision(pid,(public.my_listings()#>>'{0,revision,version}')::uuid,t,d,true,false);
 if public.my_listings()->0->>'price'<>'100' or public.pending_revisions()<>'[]' then raise exception 'seller isolation';end if;
 begin
 perform public.review_revision(pid,(public.my_listings()#>>'{0,revision,version}')::uuid,'approved','');
 raise exception 'seller approved';
 exception when others then if sqlerrm<>'Invalid decision' then raise;end if;end;
end$$;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000085';
do $$
declare pid uuid:='10000000-0000-4000-9000-000000000084'; v uuid:=(public.pending_revisions()->0->>'version')::uuid;
begin
 update public.properties set price=101 where id=pid;
 begin
 perform public.review_revision(pid,v,'approved','');
 raise exception 'conflict missed';
 exception when others then if sqlerrm<>'Listing changed' then raise;end if;end;
 update public.properties set price=100 where id=pid;
 perform public.review_revision(pid,v,'approved','OK');
 if not exists(select from public.properties where id=pid and price=125 and slug='nimra-qa84' and status='published' and builtup_area=950 and negotiated_price=80 and interest_count=1) then raise exception 'approval failed';end if;
end$$;
set local request.jwt.claim.sub='10000000-0000-4000-9000-000000000081';
do $$begin
 if (select count(*) from public.buyer_favourites)<>1 or (select count(*) from public.my_enquiries())<>2 then raise exception 'lost favourites or enquiries';end if;
end$$;
reset role;
rollback;
