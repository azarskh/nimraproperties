begin;

-- Compare only seller-editable fields. Interest and other admin activity do not invalidate drafts.
create function public.revision_fields(p public.properties) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
 'title',p.title,
 'category',p.category,
 'purpose',p.purpose,
 'property_type',p.property_type,
 'locality',p.locality,
 'price',p.price,
 'bhk',p.bhk,
 'address',p.address,
 'description',p.description,
 'carpet_area',p.carpet_area,
 'builtup_area',p.builtup_area,
 'amenities',p.amenities,
 'photos',p.photos,
 'photo_metadata',p.photo_metadata,
 'price_negotiable',p.price_negotiable,
 'maintenance',p.maintenance,
 'deposit',p.deposit,
 'listing_terms',p.listing_terms,
 'private_pricing',p.private_pricing,
 'visit_availability',p.visit_availability)
$$;
revoke all on function public.revision_fields(public.properties) from public,anon,authenticated;

create table public.listing_revisions(
 property_id uuid primary key references public.properties(id),
 version uuid not null default gen_random_uuid(),
 baseline jsonb not null,
 proposal jsonb not null,
 status text not null check(status in ('draft','pending_review','changes_requested','rejected','approved')),
 remarks text not null default '',
 updated_at timestamptz not null default now()
);
alter table public.listing_revisions enable row level security;
revoke all on public.listing_revisions from anon,authenticated,public;

create or replace function public.my_listings() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(public.revision_fields(p)||jsonb_build_object(
 'id',p.id,'ref_code',p.ref_code,'slug',p.slug,'status',p.status,'interest_count',p.interest_count,
 'application_id',p.application_id,'city',p.city,'updated_at',p.updated_at,
 'revision',case when r.property_id is not null then jsonb_build_object(
 'status',r.status,'remarks',r.remarks,'version',r.version,'proposal',case when r.status<>'approved' then r.proposal end,
 'stale',r.status<>'approved' and r.baseline<>public.revision_fields(p)) end)
 order by p.created_at desc),'[]'::jsonb)
 from public.properties p left join public.listing_revisions r on r.property_id=p.id
 where p.seller_user_id=auth.uid() and public.customer_kind()='seller' and p.deleted_at is null
$$;

create function public.save_revision(pid uuid, expected uuid, listed_at timestamptz, proposed jsonb, submit_review boolean, restart boolean)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties; snapshot jsonb;
begin
 if public.customer_kind() is distinct from 'seller' then raise exception 'Seller required'; end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() and status='published' and deleted_at is null for update;
 select * into r from public.listing_revisions where property_id=pid for update;
 snapshot:=public.revision_fields(p);
 if r.version is distinct from expected or r.status='pending_review' or
    (r.status in ('changes_requested','draft','rejected') and r.baseline<>snapshot and restart is not true)
    or p.updated_at is distinct from listed_at then raise exception 'Refresh your listing'; end if;
 if jsonb_typeof(proposed) is distinct from 'object' or not proposed ?& array(select jsonb_object_keys(snapshot))
 then raise exception 'Incomplete proposal'; end if;
 select * into v from jsonb_populate_record(null::public.properties,proposed);
 if coalesce(length(trim(v.title)),0)<3 or coalesce(length(trim(v.locality)),0)<2
 or coalesce(length(trim(v.property_type)),0)=0 or coalesce(v.category,'') not in ('plot','commercial','residential')
 or coalesce(v.purpose,'') not in ('sell','rent','lease') or coalesce(v.price,-1)<0
 or v.carpet_area<0 or v.builtup_area<0 or v.carpet_area>v.builtup_area
 or v.amenities is null or v.photos is null or cardinality(v.photos)>8
 or cardinality(v.photos)<>(select count(distinct x) from unnest(v.photos) x)
 or jsonb_array_length(v.photo_metadata) is distinct from cardinality(v.photos)
 or v.price_negotiable is null or v.listing_terms is null or v.private_pricing is null or v.visit_availability is null
 then raise exception 'Invalid property details'; end if;
 if exists(select from unnest(v.photos) with ordinality u(path,i)
 where (v.photo_metadata->(i::int-1)->>'path') is distinct from path
 or (not(path=any(p.photos)) and (split_part(path,'/',1)<>auth.uid()::text
 or path ~ '(^|/)\.\.(/|$)' or not exists(select from storage.objects o where o.bucket_id='property-photos' and o.name=path))))
 then raise exception 'Invalid photo'; end if;
 insert into public.listing_revisions(property_id,baseline,proposal,status)
 values(pid,snapshot,public.revision_fields(v),case when submit_review then 'pending_review' else 'draft' end)
 on conflict(property_id) do update set version=gen_random_uuid(),baseline=excluded.baseline,proposal=excluded.proposal,
 status=excluded.status,updated_at=now(),remarks=case when submit_review or r.status='approved' then '' else r.remarks end;
end $$;

create function public.pending_revisions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'ref',p.ref_code,'title',p.title,'version',r.version,
 'current',public.revision_fields(p),'proposal',r.proposal,'stale',r.baseline<>public.revision_fields(p) or p.status<>'published' or p.deleted_at is not null)
 order by r.updated_at),'[]'::jsonb) from public.listing_revisions r join public.properties p on p.id=r.property_id
 where public.is_admin() and r.status='pending_review'
$$;
create function public.review_revision(pid uuid, expected uuid, decision text, note text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties;
begin
 if public.is_admin() is not true or coalesce(decision,'') not in ('approved','rejected','changes_requested') or
 (decision<>'approved' and coalesce(trim(note),'')='') then raise exception 'Invalid decision'; end if;
 select * into strict p from public.properties where id=pid for update;
 select * into strict r from public.listing_revisions where property_id=pid and version=expected and status='pending_review' for update;
 if decision='approved' then
   if p.status<>'published' or p.deleted_at is not null or r.baseline<>public.revision_fields(p)
   then raise exception 'Listing changed'; end if;
   select * into v from jsonb_populate_record(null::public.properties,r.proposal);
   update public.properties set
   title=v.title,
   category=v.category,
   purpose=v.purpose,
   property_type=v.property_type,
   locality=v.locality,
   price=v.price,
   bhk=v.bhk,
   address=v.address,
   description=v.description,
   carpet_area=v.carpet_area,
   builtup_area=v.builtup_area,
   amenities=v.amenities,
   photos=v.photos,
   photo_metadata=v.photo_metadata,
   price_negotiable=v.price_negotiable,
   maintenance=v.maintenance,
   deposit=v.deposit,
   listing_terms=v.listing_terms,
   private_pricing=v.private_pricing,
   visit_availability=v.visit_availability
   where id=pid;
 end if;
 update public.listing_revisions set version=gen_random_uuid(),status=decision,remarks=trim(coalesce(note,'')),updated_at=now() where property_id=pid;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,entity_ref,action)
 values(auth.uid(),auth.jwt()->>'email','properties',pid,p.ref_code,'revision_'||decision);
end $$;
revoke execute on function public.save_revision(uuid,uuid,timestamptz,jsonb,boolean,boolean),public.pending_revisions(),public.review_revision(uuid,uuid,text,text) from public,anon;
grant execute on function public.save_revision(uuid,uuid,timestamptz,jsonb,boolean,boolean),public.pending_revisions(),public.review_revision(uuid,uuid,text,text) to authenticated;

create or replace function public.listing_photo_used(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from public.properties where object_path=any(photos))
 or exists(select from public.seller_applications where object_path=any(photo_paths))
 or exists(select from public.listing_revisions where status<>'approved' and (proposal->'photos') ? object_path)
$$;

-- Apply to new or changed measurements without blocking unrelated updates on legacy records.
create function public.check_listing_area() returns trigger language plpgsql set search_path='' as $$
declare d jsonb;
begin
 d:=case when tg_table_name='properties' then to_jsonb(new) else to_jsonb(new)->'details' end;
 if new.category<>'plot' and nullif(d->>'builtup_area','')::numeric < nullif(d->>'carpet_area','')::numeric
 then raise exception 'Built-up area cannot be smaller than carpet area'; end if;
 return new;
end $$;
create trigger property_area before insert or update of carpet_area,builtup_area,category on public.properties for each row execute function public.check_listing_area();
create trigger application_area before insert or update of details,category on public.seller_applications for each row execute function public.check_listing_area();

-- Registered buyers count once per account. A guest phone counts once unless already linked to a registered interest.
create function public.interest_total(pid uuid) returns int language sql security definer set search_path='' as $$
 with leads as (select buyer_id,right(regexp_replace(phone,'[^0-9]','','g'),10) mobile from public.enquiries where property_id=pid and kind='interest')
 select (count(distinct buyer_id)+(select count(*) from (select mobile from leads where mobile<>'' group by mobile having count(buyer_id)=0) guests))::int from leads
$$;
revoke execute on function public.interest_total(uuid) from public,anon,authenticated;
create or replace function public.bump_interest() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid; n int;
begin
 for pid in select distinct x from unnest(array[case when tg_op<>'INSERT' and old.kind='interest' then old.property_id end,
 case when tg_op<>'DELETE' and new.kind='interest' then new.property_id end]) x where x is not null order by x loop
   perform 1 from public.properties where id=pid for update;
   n:=public.interest_total(pid);
   update public.properties set interest_count=n where id=pid and interest_count<>n;
 end loop;
 return null;
end $$;
create trigger interest_refresh after delete or update of kind,phone,buyer_id,property_id on public.enquiries for each row execute function public.bump_interest();
update public.properties set interest_count=public.interest_total(id) where interest_count<>public.interest_total(id);
commit;
