begin;

-- Version collections and allow Admin refinement while visit(s) are in progress.
-- Preserve requirement identity/status, historical collection rows, and all linked visit selections.
-- Non-admin criteria mutation remains restricted to the existing pre-visit states.

create or replace function public.admin_publish_concierge_collection(requirement uuid, properties uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare collection uuid; version_number integer; count_stops integer;
  token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if properties is null or cardinality(properties) not between 1 and 12
    or cardinality(properties)<>(select count(distinct id) from unnest(properties) p(id))
  then raise exception 'Choose one to twelve distinct listings';end if;
  perform 1 from public.concierge_requirements where id=requirement and status <> 'closed' for update;
  if not found then raise exception 'This requirement cannot be curated';end if;
  perform id from public.properties where id=any(admin_publish_concierge_collection.properties) and status='published' and deleted_at is null
    and slug not like 'demo-%' order by id for share;
  get diagnostics count_stops=row_count;
  if count_stops<>cardinality(properties) then raise exception 'One or more listings are unavailable';end if;
  update public.concierge_collections set revoked_at=now() where requirement_id=requirement and revoked_at is null;
  select coalesce(max(l.version),0)+1 into version_number from public.concierge_collections l where l.requirement_id=requirement;
  insert into public.concierge_collections(requirement_id,version,token_hash,created_by)
    values(requirement,version_number,public.concierge_token_hash(token),auth.uid()) returning id into collection;
  insert into public.concierge_collection_properties(collection_id,property_id,position,snapshot_title)
    select collection,p.id,position,p.title from unnest(properties) with ordinality i(id,position)
    join public.properties p on p.id=i.id;
  update public.concierge_requirements set status=case when status='visit_requested' then status else 'awaiting_selection' end,updated_at=now() where id=requirement;
  return jsonb_build_object('id',collection,'token',token,'version',version_number);
end;
$$;

create or replace function public.update_concierge_criteria(requirement uuid, criteria jsonb, access_secret text default null)
returns void language plpgsql security definer set search_path='' as $$
declare old_criteria jsonb;
begin
  if not public.concierge_can_read(requirement,access_secret) then raise exception 'Requirement unavailable';end if;
  perform public.concierge_validate_criteria(criteria);
  select r.criteria into strict old_criteria from public.concierge_requirements r
    where r.id=requirement and (r.status in ('matching','awaiting_selection','follow_up') or (r.status='visit_requested' and public.is_admin())) for update;
  if old_criteria is not distinct from criteria then return;end if;
  -- Keep the already-shared version usable during an active visit until a replacement is ready.
  update public.concierge_collections set revoked_at=now() where requirement_id=requirement and revoked_at is null
    and exists(select 1 from public.concierge_requirements r where r.id=requirement and r.status<>'visit_requested');
  update public.concierge_requirements set criteria=update_concierge_criteria.criteria,status=case when status='visit_requested' then status else 'matching' end,updated_at=now()
    where id=requirement;
  insert into public.activity_logs(actor_id,entity_type,entity_id,action,details)
    values(auth.uid(),'concierge_requirement',requirement,'criteria_updated',jsonb_build_object('previous',old_criteria));
end;
$$;


commit;
