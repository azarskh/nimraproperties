begin;

create or replace function public.revision_fields(p public.properties) returns jsonb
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
 'facing',p.facing,
 'furnishing',p.furnishing,
 'floor_number',p.floor_number,
 'total_floors',p.total_floors,
 'property_age',p.property_age,
 'possession_status',p.possession_status,
 'listing_terms',p.listing_terms,
 'private_pricing',p.private_pricing,
 'visit_availability',p.visit_availability)
$$;

create or replace function public.my_listings() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(public.revision_fields(p)||jsonb_build_object(
 'id',p.id,'ref_code',p.ref_code,'slug',p.slug,'status',p.status,'interest_count',p.interest_count,
 'application_id',p.application_id,'city',p.city,'updated_at',p.updated_at,
 'revision',case when r.property_id is not null then jsonb_build_object(
 'status',r.status,'remarks',r.remarks,'version',r.version,'proposal',case when r.status<>'approved' then r.proposal end,
 'stale',r.status<>'approved' and (r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))) end)
 order by p.created_at desc),'[]'::jsonb)
 from public.properties p left join public.listing_revisions r on r.property_id=p.id
 where p.seller_user_id=auth.uid() and public.customer_kind()='seller' and p.deleted_at is null
$$;

create or replace function public.save_revision(pid uuid, expected uuid, listed_at timestamptz, proposed jsonb, submit_review boolean, restart boolean)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties; snapshot jsonb;
begin
 if public.customer_kind() is distinct from 'seller' then raise exception 'Seller required'; end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() and status='published' and deleted_at is null for update;
 select * into r from public.listing_revisions where property_id=pid for update;
 snapshot:=public.revision_fields(p);
 if r.version is distinct from expected or r.status='pending_review' or
    (r.status in ('changes_requested','draft','rejected') and (r.baseline<>snapshot and r.baseline<>(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status'])) and restart is not true)
    or p.updated_at is distinct from listed_at then raise exception 'Refresh your listing'; end if;
 if jsonb_typeof(proposed) is distinct from 'object' or not proposed ?& array(select jsonb_object_keys(snapshot - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))
 then raise exception 'Incomplete proposal'; end if;
 select * into v from jsonb_populate_record(p,proposed);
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

create or replace function public.pending_revisions() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'ref',p.ref_code,'title',p.title,'version',r.version,
 'current',public.revision_fields(p),'proposal',r.proposal,'stale',(r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status'])) or p.status<>'published' or p.deleted_at is not null)
 order by r.updated_at),'[]'::jsonb) from public.listing_revisions r join public.properties p on p.id=r.property_id
 where public.is_admin() and r.status='pending_review'
$$;

create or replace function public.review_revision(pid uuid, expected uuid, decision text, note text)
returns void language plpgsql security definer set search_path='' as $$
declare p public.properties; r public.listing_revisions; v public.properties;
begin
 if public.is_admin() is not true or coalesce(decision,'') not in ('approved','rejected','changes_requested') or
 (decision<>'approved' and coalesce(trim(note),'')='') then raise exception 'Invalid decision'; end if;
 select * into strict p from public.properties where id=pid for update;
 select * into strict r from public.listing_revisions where property_id=pid and version=expected and status='pending_review' for update;
 if decision='approved' then
   if p.status<>'published' or p.deleted_at is not null or (r.baseline<>public.revision_fields(p) and r.baseline<>(public.revision_fields(p) - array['facing','furnishing','floor_number','total_floors','property_age','possession_status']))
   then raise exception 'Listing changed'; end if;
   select * into v from jsonb_populate_record(p,r.proposal);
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
   facing=v.facing,
   furnishing=v.furnishing,
   floor_number=v.floor_number,
   total_floors=v.total_floors,
   property_age=v.property_age,
   possession_status=v.possession_status,
   listing_terms=v.listing_terms,
   private_pricing=v.private_pricing,
   visit_availability=v.visit_availability
   where id=pid;
 end if;
 update public.listing_revisions set version=gen_random_uuid(),status=decision,remarks=trim(coalesce(note,'')),updated_at=now() where property_id=pid;
 insert into public.activity_logs(actor_id,actor_email,entity_type,entity_id,entity_ref,action)
 values(auth.uid(),auth.jwt()->>'email','properties',pid,p.ref_code,'revision_'||decision);
end $$;

grant select (furnishing, floor_number, total_floors, property_age)
  on public.properties to service_role;

commit;
