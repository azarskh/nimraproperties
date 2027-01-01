begin;

-- All public booking and itinerary RPCs keep their explicit three-stop checks.
-- An attributed, on-site addition extends the same scheduled reservation.
alter table public.managed_visit_requests drop constraint managed_visit_requests_property_ids_check;
alter table public.managed_visit_requests add constraint managed_visit_request_has_stops check(cardinality(property_ids)>0);
alter table public.managed_visit_stops drop constraint managed_visit_stops_position_check;
alter table public.managed_visit_stops add constraint managed_tour_stop_positive_position check(position>0);

create function public.add_concierge_stop(appointment uuid, version uuid, property uuid, starts_at timestamp,
  reason text, seeker_consent text, owner_confirmation text)
returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments; r public.managed_visit_requests; p public.properties; cfg public.visit_operations_settings;
  begin_at timestamptz:=starts_at at time zone 'Asia/Kolkata'; finish_at timestamptz; new_position integer;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if coalesce(length(trim(reason)),0) not between 5 and 500 or coalesce(length(trim(seeker_consent)),0) not between 8 and 500
    or coalesce(length(trim(owner_confirmation)),0) not between 8 and 500
  then raise exception 'Record why the stop was added and how both parties agreed';end if;
  select * into strict a from public.appointments x where x.id=appointment and x.version=add_concierge_stop.version for update;
  if a.status<>'scheduled' or not (a.slot @> now()) then raise exception 'Add stops only during an active tour';end if;
  select * into strict r from public.managed_visit_requests where appointment_id=a.id
    and free_guided_visit and concierge_requirement_id is not null for update;
  select * into strict p from public.properties where id=property and status='published' and deleted_at is null
    and slug not like 'demo-%' for share;
  if property=any(r.property_ids) then raise exception 'This property is already on the tour';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  finish_at:=begin_at+make_interval(mins=>cfg.visit_minutes);
  if begin_at is null or begin_at<upper(a.slot)+make_interval(mins=>cfg.travel_buffer_minutes)
    or starts_at::date<>(lower(a.slot) at time zone 'Asia/Kolkata')::date
    or (finish_at at time zone 'Asia/Kolkata')::date<>starts_at::date
    or (finish_at at time zone 'Asia/Kolkata')::time>cfg.closes_at
  then raise exception 'Choose a later stop inside operating hours with the required travel buffer';end if;
  new_position:=cardinality(r.property_ids)+1;
  update public.managed_visit_requests set property_ids=array_append(property_ids,property) where appointment_id=a.id;
  insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,
    locality,quoted_fee_paise,access_slot,access_status)
    values(a.id,p.id,new_position,p.ref_code,p.title,p.locality,0,tstzrange(begin_at,finish_at),'confirmed');
  update public.appointments set slot=tstzrange(lower(a.slot),finish_at),version=gen_random_uuid() where id=a.id;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(a.id,auth.uid(),'admin','concierge_stop_added',
      jsonb_build_object('property_id',property,'position',new_position,'previous_slot',a.slot,'reason',reason,
        'seeker_consent',seeker_consent,'owner_confirmation',owner_confirmation,'starts_at',begin_at));
  perform public.emit_customer_notification(a.buyer,'concierge-stop:'||a.id||':'||p.id,'seeker_visit',a.id,
    'An agreed property stop was added to your tour');
  perform public.emit_customer_notification(p.seller_user_id,'concierge-stop:'||a.id||':'||p.id,'owner_visit',a.id,
    'Nimra confirmed your property stop');
end;
$$;
revoke execute on function public.add_concierge_stop(uuid,uuid,uuid,timestamp,text,text,text) from public,anon;
grant execute on function public.add_concierge_stop(uuid,uuid,uuid,timestamp,text,text,text) to authenticated;

alter table public.concierge_visit_selections
  add column feedback_token_hash bytea,
  add column feedback_expires_at timestamptz;
-- The workbook projection intentionally excludes feedback capabilities.
revoke select on public.concierge_visit_selections from service_role;
grant select(id,requirement_id,collection_id,appointment_id,property_ids,preferred_date,preferred_time,created_at)
  on public.concierge_visit_selections to service_role;

create function public.issue_concierge_feedback_link(appointment uuid)
returns text language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  update public.concierge_visit_selections s set feedback_token_hash=public.concierge_token_hash(token),
    feedback_expires_at=now()+interval '14 days'
    where s.appointment_id=appointment and exists(select 1 from public.appointments a where a.id=appointment and a.status='completed')
      and exists(select 1 from public.concierge_stop_outcomes o where o.appointment_id=appointment and o.outcome='visited');
  if not found then raise exception 'Feedback is available after a completed visit';end if;
  return token;
end;
$$;

create function public.concierge_feedback_access(appointment uuid, token text, access_secret text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id
  where s.appointment_id=appointment and a.status='completed' and public.customer_kind()<>'locked'
    and (public.concierge_can_read(s.requirement_id,access_secret)
      or public.concierge_collection_access(s.collection_id,token,access_secret)
      or (s.feedback_expires_at>now() and s.feedback_token_hash=public.concierge_token_hash(token))))
$$;

create or replace function public.concierge_feedback_stops(appointment uuid, token text default null, access_secret text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'property_id',o.property_id,
    'title',s.listing_title,'response',f.response,'comment',f.comment) order by o.position),'[]'::jsonb)
  from public.concierge_stop_outcomes o
  join public.managed_visit_stops s on s.appointment_id=o.appointment_id and s.property_id=o.property_id
  left join public.concierge_visit_feedback f on f.stop_id=o.id
  where o.appointment_id=appointment and o.outcome='visited'
    and public.concierge_feedback_access(appointment,token,access_secret)
$$;

create or replace function public.save_concierge_feedback(stop uuid, response text, comment text,
  token text default null, access_secret text default null) returns void
language plpgsql security definer set search_path='' as $$
declare v public.concierge_visit_selections;
begin
  if response is null or response not in ('interested','need_details','need_time','not_interested')
    or length(coalesce(comment,''))>1000 then raise exception 'Check feedback';end if;
  select s.* into strict v from public.concierge_visit_selections s
    join public.concierge_stop_outcomes o on o.appointment_id=s.appointment_id and o.id=stop and o.outcome='visited'
    where public.concierge_feedback_access(s.appointment_id,token,access_secret);
  insert into public.concierge_visit_feedback as f(stop_id,requirement_id,response,comment)
    values(stop,v.requirement_id,response,nullif(trim(comment),''))
    on conflict(stop_id) do update set response=excluded.response,comment=excluded.comment,updated_at=now()
    where (f.response,f.comment) is distinct from (excluded.response,excluded.comment);
end;
$$;

revoke execute on function public.concierge_feedback_access(uuid,text,text) from public,anon,authenticated;
revoke execute on function public.issue_concierge_feedback_link(uuid) from public,anon;
grant execute on function public.issue_concierge_feedback_link(uuid) to authenticated;
commit;
