begin;
-- One representative reservation per physical property/date. Participant visits remain
-- independent canonical site_visit/appointment rows, so workbook keys and history stay stable.
alter table public.visit_operations_settings add column guided_group_capacity integer not null default 4 check(guided_group_capacity between 1 and 30);
create table public.guided_visit_groups(
 id uuid primary key default gen_random_uuid(),
 property_id uuid not null references public.properties(id),
 visit_date date not null, starts_at timestamptz not null, ends_at timestamptz not null,
 anchor_appointment_id uuid not null unique references public.appointments(id),
 active boolean not null default true, owner_access_confirmed boolean not null default false,
 created_at timestamptz not null default now(),
 check(ends_at=starts_at+interval '30 minutes')
);
create unique index guided_visit_group_property_day on public.guided_visit_groups(property_id,visit_date) where active;
alter table public.appointments add column guided_group_id uuid references public.guided_visit_groups(id);
create index guided_visit_participant_group on public.appointments(guided_group_id,status);
create table public.guided_visit_details(
 appointment_id uuid primary key references public.appointments(id),
 assessment text check(assessment in ('interested','not_interested','follow_up_required')),
 follow_up_date date, notes text, actual_response text check(actual_response in ('interested','not_interested','follow_up_required')),
 response_comment text, updated_at timestamptz not null default now()
);
create table public.guided_visit_batches(
 request_key uuid primary key,requirement_id uuid not null references public.concierge_requirements(id),
 selections jsonb not null,receipt jsonb not null,created_at timestamptz not null default now()
);
alter table public.guided_visit_groups enable row level security;
alter table public.guided_visit_details enable row level security;
alter table public.guided_visit_batches enable row level security;
revoke all on public.guided_visit_groups,public.guided_visit_details,public.guided_visit_batches from public,anon,authenticated;
-- Existing server-authorized workbook export reads outcome metadata; no direct customer access.
grant select on public.guided_visit_details to service_role;

-- Only the physical anchor reserves the representative calendar. Other appointments
-- retain their existing exclusion and operational reservation semantics.
alter table public.appointments drop constraint coordinator_available;
alter table public.appointments add constraint coordinator_available exclude using gist
 ((case when status='scheduled' then slot else retained_slot end) with &&)
 where ((status='scheduled' or retained_slot is not null) and guided_group_id is null);
create or replace function public.sync_operational_calendar() returns trigger
language plpgsql security definer set search_path='' as $$
declare reserved tstzrange; base tstzmultirange;
begin
  if new.guided_group_id is not null then
    update public.operational_calendar_reservations set base_slot='{}'::tstzmultirange,provisional_slot='{}'::tstzmultirange,provisional_until=null where appointment_id=new.id;
    return new;
  end if;
  if tg_op='UPDATE' and new.slot is not distinct from old.slot
    and new.retained_slot is not distinct from old.retained_slot and new.status is not distinct from old.status then return new;end if;
  reserved:=case when new.status='scheduled' then new.slot else new.retained_slot end;
  base:=coalesce(public.operational_calendar_range(reserved,new.operational_travel_buffer),'{}'::tstzmultirange);
  insert into public.operational_calendar_reservations(appointment_id,base_slot)
    values(new.id,base)
    on conflict(appointment_id) do update set base_slot=case
      when new.status<>'scheduled' and new.retained_slot is not null
        then operational_calendar_reservations.base_slot else excluded.base_slot end,
      provisional_slot=case when new.status in ('proposed','scheduled','cancelled','reschedule_requested','completed','no_show')
        then '{}'::tstzmultirange else operational_calendar_reservations.provisional_slot end,
      provisional_until=case when new.status in ('proposed','scheduled','cancelled','reschedule_requested','completed','no_show')
        then null else operational_calendar_reservations.provisional_until end;
  return new;
end;
$$;

create function public.guided_visit_owner_available(pid uuid, day date, start_time time) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.properties p where p.id=pid and p.status='published' and p.deleted_at is null
  and p.slug not like 'demo-%' and (p.seller_contact_id is null or public.owner_contact_active(p.seller_contact_id))
  and not coalesce((p.visit_availability->'dates') ? day::text,false)
  and (not exists(select 1 from jsonb_each(case when jsonb_typeof(p.visit_availability->'days')='object' then p.visit_availability->'days' else '{}'::jsonb end) e
    where jsonb_typeof(e.value)='array' and jsonb_array_length(e.value)>0)
   or coalesce((p.visit_availability->'days'->trim(to_char(day,'Day'))) ? left(start_time::text,5),false)))
$$;
revoke execute on function public.guided_visit_owner_available(uuid,date,time) from public,anon,authenticated;

-- A non-admin caller may see availability, not the people or other properties behind each reservation.
create function public.guided_visit_slots(property uuid, visit_date date, exclude_appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 with cfg as (select * from public.visit_operations_settings where id=1),
 excluded as (select a.id,a.guided_group_id from public.appointments a where a.id=exclude_appointment and public.is_admin()),
 existing as (select g.*,
    (select count(*) from public.appointments a where a.guided_group_id=g.id and a.status in ('requested','scheduled')
      and not exists(select 1 from excluded e where e.id=a.id)) as occupied,
    exists(select 1 from public.appointments a where a.guided_group_id=g.id and a.status in ('completed','no_show')) as performed
   from public.guided_visit_groups g where g.property_id=property and g.visit_date=guided_visit_slots.visit_date and g.active),
 ignored as (select anchor_appointment_id from existing where occupied=0 and not performed),
 times as (select (visit_date+time '10:00'+n*interval '30 minutes') at time zone 'Asia/Kolkata' start_at from generate_series(0,17) n),
 slots as (
 select t.start_at,cfg.guided_group_capacity-coalesce(e.occupied,0) places
 from times t cross join cfg left join existing e on e.occupied>0 or e.performed
 where public.guided_visit_owner_available(property,guided_visit_slots.visit_date,(t.start_at at time zone 'Asia/Kolkata')::time)
   and t.start_at>=now()+make_interval(mins=>case when public.is_admin() then 0 else cfg.minimum_notice_minutes end)
   and guided_visit_slots.visit_date<=(now() at time zone 'Asia/Kolkata')::date+cfg.advance_days
   and extract(isodow from guided_visit_slots.visit_date)::smallint=any(cfg.working_days)
   and (t.start_at at time zone 'Asia/Kolkata')::time>=cfg.opens_at
   and ((t.start_at+interval '30 minutes') at time zone 'Asia/Kolkata')::time<=cfg.closes_at
   and (e.id is null or e.starts_at=t.start_at)
   and not exists(select 1 from public.operational_calendar_reservations r
     where r.held_slots && tstzmultirange(tstzrange(t.start_at,t.start_at+interval '30 minutes'))
       and r.appointment_id is distinct from e.anchor_appointment_id
       and r.appointment_id not in (select anchor_appointment_id from ignored))
   and cfg.guided_group_capacity>coalesce(e.occupied,0))
 select coalesce(jsonb_agg(jsonb_build_object('time',to_char(start_at at time zone 'Asia/Kolkata','HH24:MI'),
 'starts_at',start_at,'places_remaining',places) order by start_at),'[]'::jsonb) from slots
$$;
revoke execute on function public.guided_visit_slots(uuid,date,uuid) from public;
grant execute on function public.guided_visit_slots(uuid,date,uuid) to anon,authenticated;

create function public.reserve_guided_visit_group(pid uuid, day date, start_time time) returns uuid
language plpgsql security definer set search_path='' as $$
declare g public.guided_visit_groups; anchor uuid; start_at timestamptz:=(day+start_time) at time zone 'Asia/Kolkata';
begin
  perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
  perform 1 from public.properties where id=pid for share;
  if day is null or start_time is null or not exists(select 1 from jsonb_array_elements(public.guided_visit_slots(pid,day,null)) x where x->>'time'=left(start_time::text,5))
    or extract(second from start_time)<>0 then raise exception 'Selected guided visit slot is no longer available';end if;
  select * into g from public.guided_visit_groups x where x.property_id=pid and x.visit_date=day and x.active for update;
  if found then
    if g.starts_at<>start_at then raise exception 'Selected guided visit slot is no longer available';end if;
    return g.id;
  end if;
  insert into public.appointments(kind,status,slot,notes) values('blocked','scheduled',tstzrange(start_at,start_at+interval '30 minutes'),'Guided visit group (managed reservation)') returning id into anchor;
  insert into public.guided_visit_groups(property_id,visit_date,starts_at,ends_at,anchor_appointment_id)
    values(pid,day,start_at,start_at+interval '30 minutes',anchor) returning * into g;
  return g.id;
end;
$$;
revoke execute on function public.reserve_guided_visit_group(uuid,date,time) from public,anon,authenticated;

create function public.release_guided_visit_group(group_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare anchor uuid;
begin
 if exists(select 1 from public.appointments where guided_group_id=group_id and status in ('requested','scheduled')) then return; end if;
 update public.guided_visit_groups set active=exists(select 1 from public.appointments a where a.guided_group_id=group_id and a.status in ('completed','no_show')) where id=group_id and active returning anchor_appointment_id into anchor;
 if anchor is not null then
  perform set_config('nimra.guided_visit_operation','yes',true);
  update public.appointments set status='cancelled',retained_slot=null,version=gen_random_uuid() where id=anchor;
 end if;
end;
$$;
revoke execute on function public.release_guided_visit_group(uuid) from public,anon,authenticated;

-- Group participant operations may not bypass the dedicated booking RPCs.
create function public.guard_guided_visit_appointment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.guided_group_id is null and new.guided_group_id is null
   and not exists(select 1 from public.guided_visit_groups where anchor_appointment_id=old.id)
 then return new; end if;
 if current_setting('nimra.guided_visit_operation',true) is distinct from 'yes' then
   if old.guided_group_id is not null and new.status='cancelled'
      and not exists(select 1 from public.properties where id=old.property_id and status='published' and deleted_at is null)
   then return new;end if;
   raise exception 'Use the guided visit operations to change this reservation';
 end if;
 return new;
end;
$$;
revoke execute on function public.guard_guided_visit_appointment() from public,anon,authenticated;
create trigger guard_guided_visit_appointment before update of status,slot,retained_slot,guided_group_id
on public.appointments for each row execute function public.guard_guided_visit_appointment();

create function public.release_completed_guided_visit() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.guided_group_id is not null and (old.guided_group_id is distinct from new.guided_group_id
   or (old.status in ('requested','scheduled') and new.status not in ('requested','scheduled'))) then
   perform public.release_guided_visit_group(old.guided_group_id);
 end if;
 return new;
end;
$$;
revoke execute on function public.release_completed_guided_visit() from public,anon,authenticated;
create trigger release_completed_guided_visit after update of status,guided_group_id on public.appointments
for each row execute function public.release_completed_guided_visit();

-- New groups and existing legacy tour rows use the same canonical visit IDs.
create function public.create_guided_visit_participant(requirement uuid, collection uuid, pid uuid, day date, start_time time, remarks text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare req public.concierge_requirements; customer public.concierge_contacts; p public.properties;
 g public.guided_visit_groups; a uuid; visit uuid; request_id uuid:=gen_random_uuid(); buyer_id uuid; ref text; booked_group uuid;
begin
 select * into strict req from public.concierge_requirements where id=requirement and status<>'closed' for update;
 select * into strict customer from public.concierge_contacts where id=req.contact_id for share;
 select * into strict p from public.properties where id=pid for share;
 if customer.account_id is not null and exists(select 1 from public.buyer_profiles where user_id=customer.account_id) then buyer_id:=customer.account_id;end if;
 if exists(select 1 from public.appointments a join public.concierge_visit_selections s on s.appointment_id=a.id
   join public.concierge_requirements r on r.id=s.requirement_id where a.guided_group_id is not null and a.property_id=pid and a.status in ('requested','scheduled')
   and (r.contact_id=req.contact_id or (buyer_id is not null and a.buyer=buyer_id)))
 then raise exception 'You already have an open guided visit for this property';end if;
 booked_group:=public.reserve_guided_visit_group(pid,day,start_time);
 select * into strict g from public.guided_visit_groups where id=booked_group;
 perform set_config('nimra.guided_visit_operation','yes',true);
 insert into public.site_visits(property_id,ref_code,name,phone,email,requested_date,requested_time,message)
   values(pid,public.next_ref('VIS'),customer.full_name,customer.phone,customer.email,day,start_time::text,left(remarks,1000)) returning id,ref_code into visit,ref;
 update public.appointments set buyer=buyer_id,guided_group_id=g.id,slot=tstzrange(g.starts_at,g.ends_at),buyer_confirmation='request'
   where visit_id=visit returning id into strict a;
 insert into public.managed_visit_requests(appointment_id,buyer_id,request_key,property_ids,quoted_fee_paise,quote_status,free_guided_visit,concierge_requirement_id)
   values(a,buyer_id,request_id,array[pid],0,'priced',true,requirement);
 insert into public.managed_visit_stops(appointment_id,property_id,position,property_reference,listing_title,locality,quoted_fee_paise,access_slot,access_status)
   values(a,pid,1,p.ref_code,p.title,p.locality,0,tstzrange(g.starts_at,g.ends_at),'pending');
 insert into public.concierge_visit_selections(requirement_id,collection_id,appointment_id,request_key,property_ids,preferred_date,preferred_time)
   values(requirement,collection,a,request_id,array[pid],day,start_time);
 insert into public.guided_visit_details(appointment_id) values(a);
 update public.concierge_requirements set status='visit_requested',updated_at=now() where id=requirement;
 return jsonb_build_object('id',a,'reference',ref,'property_id',pid,'property_title',p.title,'starts_at',g.starts_at,'ends_at',g.ends_at,'status','requested');
end;
$$;
revoke execute on function public.create_guided_visit_participant(uuid,uuid,uuid,date,time,text) from public,anon,authenticated;

create function public.submit_concierge_visit_slots(requirement uuid, collection uuid, token text, access_secret text, selections jsonb, request_key uuid, contact_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare item record; receipt jsonb:='[]'::jsonb; prior public.guided_visit_batches;
begin
 if contact_confirmed is distinct from true or request_key is null or not(public.concierge_can_read(requirement,access_secret) or
   exists(select 1 from public.concierge_collections c where c.id=collection and c.requirement_id=requirement and public.concierge_collection_access(collection,token,access_secret)))
 then raise exception 'Open your current requirement or collection before requesting a visit';end if;
 if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections) not between 1 and 3
   or (select count(distinct x->>'property_id') from jsonb_array_elements(selections) x)<>jsonb_array_length(selections)
 then raise exception 'Choose one to three distinct properties';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into prior from public.guided_visit_batches b where b.request_key=submit_concierge_visit_slots.request_key;
 if found then
  if prior.requirement_id<>requirement or prior.selections<>selections then raise exception 'Request key already used';end if;
  return prior.receipt;
 end if;
 if collection is not null and (not public.concierge_collection_access(collection,token,access_secret)
   or jsonb_array_length(selections)<>(select count(*) from public.concierge_collection_properties cp join jsonb_array_elements(selections) x on cp.property_id=(x->>'property_id')::uuid where cp.collection_id=collection))
 then raise exception 'Choose listings from the current collection';end if;
 if (select count(*) from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id where s.requirement_id=requirement and a.status not in ('completed','cancelled','no_show'))+jsonb_array_length(selections)>3
 then raise exception 'This requirement already has open visits';end if;
 for item in select (x->>'property_id')::uuid pid,(x->>'date')::date as visit_day,(x->>'time')::time start_time from jsonb_array_elements(selections) x loop
   receipt:=receipt||jsonb_build_array(public.create_guided_visit_participant(requirement,collection,item.pid,item.visit_day,item.start_time,null));
 end loop;
 insert into public.guided_visit_batches values(request_key,requirement,selections,receipt,now());
 return receipt;
end;
$$;
revoke execute on function public.submit_concierge_visit_slots(uuid,uuid,text,text,jsonb,uuid,boolean) from public;
grant execute on function public.submit_concierge_visit_slots(uuid,uuid,text,text,jsonb,uuid,boolean) to anon,authenticated;

create function public.request_guided_visit_slots(selections jsonb, request_key uuid, remarks text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare customer public.buyer_profiles; prior public.guided_visit_batches; contact uuid; req uuid; item record;
 receipt jsonb:='[]'::jsonb; purpose text;
begin
 if public.customer_kind()<>'buyer' or request_key is null then raise exception 'Seeker account required';end if;
 if jsonb_typeof(selections) is distinct from 'array' or jsonb_array_length(selections) not between 1 and 3
   or (select count(distinct x->>'property_id') from jsonb_array_elements(selections) x)<>jsonb_array_length(selections)
 then raise exception 'Choose one to three distinct properties';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into strict customer from public.buyer_profiles where user_id=auth.uid();
 select * into prior from public.guided_visit_batches b where b.request_key=request_guided_visit_slots.request_key;
 if found then
  if prior.selections<>selections or not public.concierge_can_read(prior.requirement_id,null) then raise exception 'Request key already used';end if;
  return prior.receipt;
 end if;
 insert into public.concierge_contacts as c(account_id,full_name,phone,email,contact_via)
  values(auth.uid(),customer.full_name,public.concierge_phone(customer.phone),customer.email,'website')
  on conflict(account_id) do update set updated_at=now() returning c.id into contact;
 select p.purpose into strict purpose from public.properties p where p.id=(selections->0->>'property_id')::uuid;
 insert into public.concierge_requirements(contact_id,source,criteria,request_key,guest_secret_hash)
   values(contact,'website',jsonb_build_object('purpose',purpose,'notes',left(coalesce(remarks,''),1000)),gen_random_uuid(),public.concierge_token_hash(replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''))) returning id into req;
 for item in select (x->>'property_id')::uuid pid,(x->>'date')::date as visit_day,(x->>'time')::time start_time from jsonb_array_elements(selections) x loop
   receipt:=receipt||jsonb_build_array(public.create_guided_visit_participant(req,null,item.pid,item.visit_day,item.start_time,remarks));
 end loop;
 insert into public.guided_visit_batches values(request_key,req,selections,receipt,now());
 return receipt;
end;
$$;
revoke execute on function public.request_guided_visit_slots(jsonb,uuid,text) from public,anon;
grant execute on function public.request_guided_visit_slots(jsonb,uuid,text) to authenticated;

create function public.admin_add_guided_visit(requirement uuid, property uuid, visit_date date, visit_time time, reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin if not public.is_admin() or length(trim(coalesce(reason,'')))<5 then raise exception 'Record Seeker consent and reason';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 return public.create_guided_visit_participant(requirement,null,property,visit_date,visit_time,reason);
end;$$;
revoke execute on function public.admin_add_guided_visit(uuid,uuid,date,time,text) from public,anon;
grant execute on function public.admin_add_guided_visit(uuid,uuid,date,time,text) to authenticated;

create function public.admin_guided_visit_capacity(capacity integer default null) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not public.is_admin() then raise exception 'Administrator required';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 if capacity is not null then
  if capacity not between 1 and 30 then raise exception 'Choose capacity from 1 to 30';end if;
  if exists(select 1 from public.guided_visit_groups g join public.appointments a on a.guided_group_id=g.id where g.active and g.ends_at>now() and a.status in ('requested','scheduled') group by g.id having count(*)>capacity)
    then raise exception 'Capacity cannot be lower than a current reservation';end if;
  update public.visit_operations_settings set guided_group_capacity=capacity where id=1;
 end if;
 select guided_group_capacity into n from public.visit_operations_settings where id=1; return n;
end;
$$;
revoke execute on function public.admin_guided_visit_capacity(integer) from public,anon;
grant execute on function public.admin_guided_visit_capacity(integer) to authenticated;

create function public.admin_visit_operations(appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select case when public.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
 'id',a.id,'reference',v.ref_code,'property_id',p.id,'property_title',p.title,'property_reference',p.ref_code,
 'property_slug',p.slug,'property_image',p.photos[1],'locality',p.locality,'seeker_name',v.name,'seeker_phone',v.phone,'seeker_email',v.email,
 'owner_name',coalesce(c.full_name,p.owner_name),'owner_phone',coalesce(c.phone,p.owner_phone),
 'starts_at',lower(a.slot),'ends_at',upper(a.slot),'status',case when a.status='cancelled' and exists(select 1 from public.appointment_events e where e.appointment_id=a.id and e.action='guided_visit_skip') then 'skipped' else a.status end,'requirement_id',s.requirement_id,'group_id',g.id,
 'group_capacity',cfg.guided_group_capacity,'participant_count',(select count(*) from public.appointments other where other.guided_group_id=g.id and other.status in ('requested','scheduled')),
 'assessment',d.assessment,'follow_up_date',d.follow_up_date,'notes',d.notes,'actual_response',coalesce(d.actual_response,case f.response when 'need_details' then 'follow_up_required' when 'need_time' then 'follow_up_required' else f.response end),'response_comment',coalesce(d.response_comment,f.comment),
 'owner_access_confirmed',g.owner_access_confirmed,'created_at',a.created_at,
 'history',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'created_at',e.created_at,'details',e.details) order by e.created_at desc) from public.appointment_events e where e.appointment_id=a.id),'[]'::jsonb)
 ) order by lower(a.slot),a.id),'[]'::jsonb) else '[]'::jsonb end
 from public.appointments a join public.guided_visit_groups g on g.id=a.guided_group_id join public.site_visits v on v.id=a.visit_id join public.properties p on p.id=a.property_id
 join public.guided_visit_details d on d.appointment_id=a.id
 left join public.seller_contacts c on c.id=p.seller_contact_id
 left join public.concierge_visit_selections s on s.appointment_id=a.id
 left join public.concierge_stop_outcomes o on o.appointment_id=a.id and o.property_id=p.id
 left join public.concierge_visit_feedback f on f.stop_id=o.id
 cross join public.visit_operations_settings cfg where cfg.id=1 and (appointment is null or a.id=appointment)
$$;
revoke execute on function public.admin_visit_operations(uuid) from public,anon;
grant execute on function public.admin_visit_operations(uuid) to authenticated;

create function public.admin_visit_operation_action(appointment uuid, operation text, visit_date date default null, visit_time time default null,
 reason text default null, assessment text default null, follow_up_date date default null, notes text default null,
 actual_response text default null,response_comment text default null) returns void
language plpgsql security definer set search_path='' as $$
declare a public.appointments; g public.guided_visit_groups; target public.guided_visit_groups; other record;
  previous tstzrange; active_count integer; result_status text; booked_group uuid;
begin
 if not public.is_admin() then raise exception 'Administrator required';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 perform set_config('nimra.guided_visit_operation','yes',true);
 select * into strict a from public.appointments where id=appointment and guided_group_id is not null for update;
 select * into strict g from public.guided_visit_groups where id=a.guided_group_id for update;
 previous:=a.slot;
 if operation='confirm' then
   if a.status not in ('requested','scheduled') or g.starts_at<=now() or not public.guided_visit_owner_available(g.property_id,g.visit_date,(g.starts_at at time zone 'Asia/Kolkata')::time) then raise exception 'Visit no longer available; reschedule or cancel';end if;
   update public.guided_visit_groups set owner_access_confirmed=true where id=g.id;
   for other in select id,visit_id from public.appointments where guided_group_id=g.id and status='requested' for update loop
     update public.managed_visit_stops set access_status='confirmed' where appointment_id=other.id;
     update public.appointments set status='scheduled',seller_confirmation='manual',buyer_confirmation='request',version=gen_random_uuid() where id=other.id;
     update public.site_visits set status='confirmed',confirmed_date=g.visit_date,confirmed_time=(g.starts_at at time zone 'Asia/Kolkata')::time::text where id=other.visit_id;
     insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details) values(other.id,auth.uid(),'admin','guided_visit_confirmed',jsonb_build_object('group_id',g.id,'starts_at',g.starts_at));
   end loop;
   return;
 elsif operation in ('cancel','skip') then
   if a.status not in ('requested','scheduled') or length(trim(coalesce(reason,'')))<3 then raise exception 'Enter a cancellation reason for an active visit';end if;
   update public.appointments set status='cancelled',retained_slot=null,cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason=left(trim(reason),1000),version=gen_random_uuid() where id=a.id;
   update public.site_visits set status='cancelled' where id=a.visit_id;
 elsif operation='reschedule' then
   if a.status not in ('requested','scheduled') or length(trim(coalesce(reason,'')))<3 then raise exception 'Enter a reschedule reason for an active visit';end if;
   if not exists(select 1 from jsonb_array_elements(public.guided_visit_slots(a.property_id,visit_date,a.id)) x where x->>'time'=left(visit_time::text,5)) then raise exception 'Selected guided visit slot is no longer available';end if;
   if g.visit_date=visit_date and (g.starts_at at time zone 'Asia/Kolkata')::time=visit_time then return;end if;
   -- Release old anchor only if the moving participant was the last seat; rollback restores both on conflict.
   select count(*) into active_count from public.appointments where guided_group_id=g.id and status in ('requested','scheduled');
   if active_count=1 then
     update public.guided_visit_groups set active=exists(select 1 from public.appointments where guided_group_id=g.id and status in ('completed','no_show')) where id=g.id;
     update public.appointments set status='cancelled',retained_slot=null,version=gen_random_uuid() where id=g.anchor_appointment_id;
   end if;
   booked_group:=public.reserve_guided_visit_group(a.property_id,visit_date,visit_time);
   select * into strict target from public.guided_visit_groups where id=booked_group;
   update public.appointments set guided_group_id=target.id,slot=tstzrange(target.starts_at,target.ends_at),status='requested',seller_confirmation=null,buyer_confirmation='request',version=gen_random_uuid(),reschedule_count=reschedule_count+1 where id=a.id;
   update public.managed_visit_stops set access_slot=tstzrange(target.starts_at,target.ends_at),access_status='pending',access_version=gen_random_uuid() where appointment_id=a.id;
   update public.site_visits set status='requested',requested_date=visit_date,requested_time=visit_time::text,confirmed_date=null,confirmed_time=null where id=a.visit_id;
   update public.concierge_visit_selections set preferred_date=visit_date,preferred_time=visit_time where appointment_id=a.id;
 elsif operation in ('complete','no_show') then
   if a.status<>'scheduled' or lower(a.slot)>now() then raise exception 'A scheduled visit must have started';end if;
   if operation='complete' then
     insert into public.concierge_stop_outcomes(appointment_id,property_id,position,outcome,notes,recorded_by)
       values(a.id,a.property_id,1,'visited',left(notes,1000),auth.uid()) on conflict(appointment_id,property_id) do nothing;
     result_status:='completed';
     update public.guided_visit_details d set assessment=admin_visit_operation_action.assessment,follow_up_date=admin_visit_operation_action.follow_up_date,notes=left(admin_visit_operation_action.notes,2000),updated_at=now() where appointment_id=a.id;
   else result_status:='no_show';end if;
   update public.appointments set status=result_status,version=gen_random_uuid() where id=a.id;
   update public.site_visits set status=case when result_status='completed' then 'completed' else 'cancelled' end where id=a.visit_id;
 elsif operation='update_outcome' then
   if a.status<>'completed' then raise exception 'Record outcome after the visit';end if;
   update public.guided_visit_details d set assessment=coalesce(admin_visit_operation_action.assessment,d.assessment),follow_up_date=coalesce(admin_visit_operation_action.follow_up_date,d.follow_up_date),notes=coalesce(left(admin_visit_operation_action.notes,2000),d.notes),updated_at=now() where appointment_id=a.id;
 elsif operation='complete_follow_up' then
   update public.guided_visit_details set follow_up_date=null,updated_at=now() where appointment_id=a.id;
 elsif operation='record_response' then
   if a.status<>'completed' then raise exception 'Record Seeker feedback after the visit';end if;
   update public.guided_visit_details d set actual_response=admin_visit_operation_action.actual_response,response_comment=left(admin_visit_operation_action.response_comment,2000),updated_at=now() where appointment_id=a.id;
 else raise exception 'Unknown guided visit operation';end if;
 insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
  values(a.id,auth.uid(),'admin','guided_visit_'||operation,jsonb_build_object('reason',left(reason,1000),'previous_slot',previous,'new_slot',(select slot from public.appointments where id=a.id),'assessment',assessment,'follow_up_date',follow_up_date,'notes',left(notes,2000),'actual_response',actual_response,'response_comment',left(response_comment,2000)));
end;
$$;
revoke execute on function public.admin_visit_operation_action(uuid,text,date,time,text,text,date,text,text,text) from public,anon;
grant execute on function public.admin_visit_operation_action(uuid,text,date,time,text,text,date,text,text,text) to authenticated;

-- Refresh requirement state only after its final active visit is closed.
create or replace function public.finish_concierge_visit() returns trigger
language plpgsql security definer set search_path='' as $$
declare requirement uuid;
begin
 if new.status=old.status or new.status not in ('completed','cancelled','no_show') then return new;end if;
 select requirement_id into requirement from public.concierge_visit_selections where appointment_id=new.id;
 if not found then return new;end if;
 if new.status='completed' and exists(select 1 from public.managed_visit_stops s where s.appointment_id=new.id
   and not exists(select 1 from public.concierge_stop_outcomes o where o.appointment_id=new.id and o.property_id=s.property_id))
 then raise exception 'Record the outcome of every stop before completing the visit';end if;
 if new.status='no_show' and exists(select 1 from public.concierge_stop_outcomes o where o.appointment_id=new.id and o.outcome='visited') then raise exception 'A visited stop is recorded for this tour';end if;
 if not exists(select 1 from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id
   where s.requirement_id=requirement and a.id<>new.id and a.status not in ('completed','cancelled','no_show')) then
 update public.concierge_requirements set status='follow_up',updated_at=now() where id=requirement and status='visit_requested';
 end if;
 return new;
end;
$$;
-- Old clients cannot request conflicting unreserved tours after the cutover.
revoke execute on function public.submit_concierge_visit(uuid,uuid,text,text,uuid[],date,time,uuid,boolean), public.request_free_guided_visit(uuid[],date,time,uuid,text) from public,anon,authenticated;
create or replace function public.guard_managed_visit_scheduling() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  booking public.managed_visit_requests; settings public.visit_operations_settings;
  stops integer; duration integer; local_open timestamp; local_close timestamp;
  proposing boolean:=new.status='proposed' and new.version is distinct from old.version;
  scheduling boolean:=new.status='scheduled' and old.status is distinct from new.status;
begin
  if new.guided_group_id is not null then return new;end if;
  select * into booking from public.managed_visit_requests where appointment_id=new.id;
  if not found then return new;end if;
  stops:=cardinality(booking.property_ids);
  if new.buyer_confirmation in ('manual','account')
    and new.buyer_confirmation is distinct from old.buyer_confirmation
  then
    if booking.free_guided_visit then
      if not public.managed_visit_access_ready(new.id) then
        raise exception 'Confirm Owner access at every property before the Seeker confirms';
      end if;
    elsif not exists(select 1 from public.managed_visit_acceptances
      where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot)
    then raise exception 'Seeker must accept the current proposal and terms';end if;
  end if;

  if proposing or scheduling then
    select * into strict settings from public.visit_operations_settings where id=1;
    duration:=stops*settings.visit_minutes+(stops-1)*settings.travel_buffer_minutes;
    local_open:=lower(new.slot) at time zone 'Asia/Kolkata';
    local_close:=upper(new.slot) at time zone 'Asia/Kolkata';
    if proposing and (new.slot is null or local_close-local_open<>make_interval(mins=>duration)
      or (not public.is_operating_exception(new.id,new.slot) and (local_open::date<>local_close::date
      or local_open::time<settings.opens_at or local_close::time>settings.closes_at
      or extract(isodow from local_open)::smallint<>all(settings.working_days)
      or lower(new.slot)<now()+make_interval(mins=>settings.minimum_notice_minutes)
      or local_open::date>(now() at time zone 'Asia/Kolkata')::date+settings.advance_days)))
    then raise exception 'Choose an operational slot with the required visit and travel duration';end if;
    if stops>1 and booking.grouping_reviewed_at is null
    then raise exception 'Approve the practical tour grouping before proposing a schedule';end if;
    if exists(select 1 from public.managed_visit_stops st join public.properties p on p.id=st.property_id
      where st.appointment_id=new.id and (p.status<>'published' or p.deleted_at is not null))
    then raise exception 'An itinerary property is no longer available';end if;
  end if;
  if proposing then
    update public.managed_visit_stops st set
      access_slot=tstzrange(
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)),
        lower(new.slot)+make_interval(mins=>(st.position-1)*(settings.visit_minutes+settings.travel_buffer_minutes)+settings.visit_minutes)),
      access_status='pending',access_version=gen_random_uuid()
      where st.appointment_id=new.id;
  end if;
  if scheduling and exists(select 1 from public.managed_visit_stops
    where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Confirm access at every property before scheduling';end if;
  if not proposing and new.seller_confirmation in ('account','manual')
    and new.seller_confirmation is distinct from old.seller_confirmation
    and exists(select 1 from public.managed_visit_stops
      where appointment_id=new.id and access_status<>'confirmed')
  then raise exception 'Record access separately for each property';end if;
  if scheduling and booking.free_guided_visit and (
    not public.managed_visit_access_ready(new.id)
    or coalesce(new.buyer_confirmation,'') not in ('account','manual')
  ) then raise exception 'Confirm Owner access and the Seeker’s proposed timing before scheduling';end if;
  if scheduling and not booking.free_guided_visit and not exists(select 1 from public.managed_visit_acceptances
    where appointment_id=new.id and invalidated_at is null and proposal_slot=new.slot and (fee_paise=0 or public.managed_visit_has_verified_payment(id)))
  then raise exception 'Managed booking acceptance or verified payment is required';end if;
  if not booking.free_guided_visit and (new.status in ('cancelled','reschedule_requested')
    or new.slot is distinct from old.slot or proposing)
  then
    update public.managed_visit_acceptances set invalidated_at=now()
      where appointment_id=new.id and invalidated_at is null;
  end if;
  return new;
end;
$$;
create or replace function public.calendar_items()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'guided_group_id', a.guided_group_id,
    'version', a.version,
    'kind', a.kind,
    'status', a.status,
    'title', concat_ws(' · ', p.ref_code, p.title),
    'reference', coalesce(v.ref_code, s.ref_code),
    'property', case when p.id is not null then jsonb_build_object(
      'reference', p.ref_code, 'title', p.title, 'locality', p.locality
    ) end,
    'start', lower(a.slot),
    'finish', upper(a.slot),
    'reservation', lower(case when a.status = 'scheduled' then a.slot else a.retained_slot end),
    'buyerConfirmed', a.buyer_confirmation,
    'sellerConfirmed', a.seller_confirmation,
    'payment', s.payment_status,
    'serviceCharge', s.charge,
    'requestedDate', case when public.is_admin() or a.buyer = auth.uid() then v.requested_date end,
    'requestedTime', case when public.is_admin() or a.buyer = auth.uid() then v.requested_time end,
    'preferences', case when public.is_admin() or a.buyer = auth.uid() or a.kind <> 'visit'
      then a.preferences end,
    'history', case when public.is_admin() then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', ev.action, 'at', ev.created_at, 'actor', ev.actor_role, 'details', ev.details::text
      ) order by ev.created_at), '[]')
      from public.appointment_events ev where ev.appointment_id = a.id
    ) end,
    'admin', case when public.is_admin() then jsonb_build_object(
      'notes', a.notes,
      'availability', p.visit_availability,
      'contact', concat_ws(' · ', v.name, v.phone,
        coalesce(sp.full_name, s.contact_name, p.owner_name), coalesce(sp.phone, s.contact_phone, p.owner_phone)),
      'buyer', case when a.kind = 'visit' then jsonb_build_object(
        'id', bp.user_id, 'name', coalesce(v.name, bp.full_name),
        'phone', coalesce(v.phone, bp.phone), 'email', coalesce(nullif(v.email, ''), bp.email)
      ) end,
      'seller', case when a.kind <> 'blocked' then jsonb_build_object(
        'id', coalesce(sc.id, pc.id),
        'name', coalesce(nullif(sp.full_name, ''), sc.full_name, s.contact_name, pc.full_name, p.owner_name),
        'phone', coalesce(nullif(sp.phone, ''), sc.phone, s.contact_phone, pc.phone, p.owner_phone),
        'email', coalesce(nullif(sp.email, ''), sc.email, pc.email, p.owner_email)
      ) end
    ) end
  ) order by lower(a.slot) nulls first, a.created_at), '[]'::jsonb)
  from public.appointments a
  left join public.properties p on p.id = a.property_id
  left join public.site_visits v on v.id = a.visit_id
  left join public.photo_shoots s on s.id = a.shoot_id
  left join public.buyer_profiles bp on bp.user_id = a.buyer
  left join public.seller_profiles sp on sp.user_id = a.seller
  left join public.seller_contacts sc on sc.auth_user_id = a.seller
  left join public.seller_contacts pc on pc.id = p.seller_contact_id
  where not exists(select 1 from public.guided_visit_groups g where g.anchor_appointment_id=a.id)
 and (public.is_admin() or (public.customer_kind()='buyer' and a.buyer=auth.uid()) or (public.customer_kind()='seller' and (a.seller=auth.uid() or (a.guided_group_id is not null and pc.auth_user_id=auth.uid() and public.owner_contact_active(pc.id)))));
$$;

create or replace function public.concierge_appointment_access(appointment uuid, token text, access_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_visit_selections v join public.concierge_requirements r on r.id=v.requirement_id
 where v.appointment_id=appointment and public.customer_kind()<>'locked' and (
 public.concierge_can_read(v.requirement_id,access_secret)
 or exists(select 1 from public.concierge_collections c where c.requirement_id=v.requirement_id and public.concierge_collection_access(c.id,token,access_secret))))
$$;

create or replace function public.concierge_feedback_access(appointment uuid, token text, access_secret text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.concierge_visit_selections s join public.appointments a on a.id=s.appointment_id
 where s.appointment_id=appointment and a.status='completed' and public.customer_kind()<>'locked'
 and (public.concierge_appointment_access(appointment,token,access_secret) or (s.feedback_expires_at>now() and s.feedback_token_hash=public.concierge_token_hash(token))))
$$;

create function public.customer_cancel_guided_visit(appointment uuid, token text default null, access_secret text default null, reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments;
begin
 if public.is_admin() or length(trim(coalesce(reason,'')))<3 then raise exception 'Enter a cancellation reason';end if;
 perform pg_advisory_xact_lock(hashtext('nimra-guided-group-calendar'));
 select * into strict a from public.appointments x where x.id=appointment and x.guided_group_id is not null for update;
 if not(public.concierge_appointment_access(appointment,token,access_secret) or (public.customer_kind()='buyer' and a.buyer=auth.uid()))
 or a.status not in ('requested','scheduled') or lower(a.slot)<=now()
 then raise exception 'This visit is not available to cancel';end if;
 perform set_config('nimra.guided_visit_operation','yes',true);
 update public.appointments set status='cancelled',retained_slot=null,cancellation_reason=left(reason,1000),cancelled_at=now(),cancelled_by=auth.uid(),version=gen_random_uuid() where id=a.id;
 update public.site_visits set status='cancelled' where id=a.visit_id;
 insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
 values(a.id,auth.uid(),'buyer','guided_visit_cancel',jsonb_build_object('reason',left(reason,1000)));
end;
$$;
revoke execute on function public.customer_cancel_guided_visit(uuid,text,text,text) from public;
grant execute on function public.customer_cancel_guided_visit(uuid,text,text,text) to anon,authenticated;

create or replace function public.concierge_appointment_view(appointment uuid, token text default null, access_secret text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',a.version,'status',a.status,'grouped',a.guided_group_id is not null,
 'ready',case when a.guided_group_id is not null then a.status='scheduled' else public.managed_visit_access_ready(a.id) end,
 'can_respond',a.guided_group_id is not null or c.verified_at is not null or (a.buyer=auth.uid() and public.customer_kind()='buyer'),
 'confirmed',a.status='scheduled' or coalesce(a.buyer_confirmation in ('manual','account'),false),
 'starts_at',case when a.guided_group_id is not null or a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id) then lower(a.slot) end,
 'meeting_point',case when a.status in ('scheduled','completed') then cfg.origin_label end,
 'itinerary',case when a.guided_group_id is not null or a.status in ('scheduled','completed') or public.managed_visit_access_ready(a.id)
 then (select jsonb_agg(jsonb_build_object('title',s.listing_title,'time',lower(s.access_slot)) order by s.position) from public.managed_visit_stops s where s.appointment_id=a.id)
 else '[]'::jsonb end)
 from public.appointments a join public.concierge_visit_selections v on v.appointment_id=a.id
 join public.concierge_requirements r on r.id=v.requirement_id join public.concierge_contacts c on c.id=r.contact_id
 cross join public.visit_operations_settings cfg where a.id=appointment and cfg.id=1 and public.concierge_appointment_access(appointment,token,access_secret)
$$;


create or replace function public.open_concierge_collection(collection uuid, token text default null, access_secret text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  if not public.concierge_collection_access(collection,token,access_secret) then return null;end if;
  if not public.is_admin() then
    update public.concierge_collections set opened_at=now()
      where id=collection and opened_at is null and revoked_at is null and expires_at>now();
  end if;
  select jsonb_build_object('id',l.id,'requirement_id',r.id,'reference',r.reference,'status',r.status,'version',l.version,
    'properties',coalesce(jsonb_agg(jsonb_build_object('title',coalesce(p.title,s.snapshot_title),
      'id',p.id,'slug',p.slug,'price',p.price,'locality',p.locality,
      'property_type',p.property_type,'bhk',p.bhk,'available',p.id is not null
    ) order by s.position),'[]'::jsonb),
    'visits',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'reference',v.ref_code,'status',a.status,'starts_at',case when a.guided_group_id is not null or a.status in ('scheduled','completed') then lower(a.slot) end) order by x.created_at desc) from public.concierge_visit_selections x join public.appointments a on a.id=x.appointment_id join public.site_visits v on v.id=a.visit_id where x.requirement_id=r.id),'[]'::jsonb),
    'latest_visit',(select jsonb_build_object('id',a.id,'reference',v.ref_code,'status',a.status,'starts_at',
      case when a.guided_group_id is not null or a.status in ('scheduled','completed') then lower(a.slot) end)
      from public.concierge_visit_selections x join public.appointments a on a.id=x.appointment_id
      join public.site_visits v on v.id=a.visit_id where x.requirement_id=r.id order by x.created_at desc limit 1))
    into result
    from public.concierge_collections l join public.concierge_requirements r on r.id=l.requirement_id
    join public.concierge_collection_properties s on s.collection_id=l.id
    left join public.properties p on p.id=s.property_id and p.status='published'
      and p.deleted_at is null and p.slug not like 'demo-%'
    where l.id=collection and l.revoked_at is null and l.expires_at>now() group by l.id,r.id;
  return result;
end;
$$;
commit;
