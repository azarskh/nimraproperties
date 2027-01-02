-- After 0104, run inside rollback-only synthetic test transaction.
do $publication_terms$
declare admin uuid; contact uuid:=gen_random_uuid(); listing uuid:=gen_random_uuid(); failed boolean:=false; original uuid; second_contact uuid:=gen_random_uuid(); activation uuid:=gen_random_uuid();
begin
 select user_id into strict admin from public.user_roles where role='admin' limit 1;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 select id into original from public.properties where status='published' limit 1;
 if original is not null then update public.properties set status='published' where id=original;end if;
 insert into public.seller_contacts(id,full_name) values(contact,'Synthetic terms owner');
 insert into public.properties(id,slug,title,category,purpose,property_type,city,locality,price,seller_contact_id,status,photos) values(listing,'pub-terms-qa-'||listing,'Synthetic publication consent','residential','sell','Apartment','Pune','Test',10000,contact,'draft','{}');
 if public.admin_listing_publication_consent(listing) then raise exception 'Incorrect consent readiness before acceptance';end if;
 begin update public.properties set status='published' where id=listing;exception when others then failed:=sqlerrm like 'Obtain approval of the current Nimra Terms%';end;
 if not failed then raise exception 'Publication without terms not denied';end if;
 perform set_config('request.jwt.claim.sub','',true);
 failed:=false;begin perform public.admin_attest_property_terms(listing,'2027-01-02-v2',true,'phone');exception when others then failed:=true;end;
 if not failed then raise exception 'Nonadmin attestation allowed';end if;
 perform set_config('request.jwt.claim.sub',admin::text,true);
 failed:=false;begin perform public.admin_attest_property_terms(listing,'2027-01-02-v2',false,'phone');exception when others then failed:=true;end;
 if not failed then raise exception 'Unchecked attestation allowed';end if;
 perform public.admin_attest_property_terms(listing,'2027-01-02-v2',true,'whatsapp');
 if public.admin_listing_publication_consent(listing) is distinct from true then raise exception 'Accepted consent flag not available';end if;
 insert into public.seller_contacts(id,full_name) values(second_contact,'Synthetic distinct new owner');
 -- Simulate future privileged ownership reassignment only in this rollback fixture. Existing app guard independently blocks direct reassignment.
 alter table public.properties disable trigger preserve_listing_identity;
 update public.properties set seller_contact_id=second_contact where id=listing;
 alter table public.properties enable trigger preserve_listing_identity;
 if exists(select 1 from jsonb_array_elements(public.admin_nimra_terms('property',listing)) e where e->>'subject_matches_current_owner'='true') then raise exception 'Reassigned contact retained old acceptance';end if;
 failed:=false;begin update public.properties set status='published' where id=listing;exception when others then failed:=sqlerrm like 'Obtain approval of the current Nimra Terms%';end;
 if not failed then raise exception 'Different Owner inherited prior acceptance';end if;
 if public.admin_listing_publication_consent(listing) then raise exception 'Consent flag incorrectly retained after reassignment';end if;
 alter table public.properties disable trigger preserve_listing_identity;
 update public.properties set seller_contact_id=contact where id=listing;
 alter table public.properties enable trigger preserve_listing_identity;
 insert into auth.users(id,email,raw_user_meta_data) values(activation,activation||'@example.invalid','{"full_name":"Synthetic same linked Owner"}');
 update public.seller_contacts set auth_user_id=activation where id=contact;
 update public.properties set seller_user_id=activation where id=listing;
 if not exists(select 1 from jsonb_array_elements(public.admin_nimra_terms('property',listing)) e where e->>'subject_matches_current_owner'='true' and e->>'subject_owner_contact_id'=contact::text) then raise exception 'Same contact activation incorrectly invalidated terms';end if;
 update public.properties set status='published' where id=listing;
 if not exists(select 1 from jsonb_array_elements(public.admin_nimra_terms('property',listing)) e where e->>'actor_role'='admin_attestation' and e->>'source'='whatsapp') then raise exception 'Publication consent audit missing';end if;
end $publication_terms$;
