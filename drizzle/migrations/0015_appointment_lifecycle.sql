begin;
alter table public.appointments add column if not exists retained_slot tstzrange;
alter table public.appointments add column if not exists cancelled_by uuid;
alter table public.appointments add column if not exists cancelled_at timestamptz;
alter table public.appointments add column if not exists cancellation_reason text;
alter table public.appointments add column if not exists original_slot tstzrange;
alter table public.appointments add column if not exists reschedule_count integer not null default 0;
create table if not exists public.appointment_events(id uuid primary key default gen_random_uuid(),appointment_id uuid not null references public.appointments(id),actor_id uuid,actor_role text not null,action text not null,details jsonb not null default '{}',created_at timestamptz not null default now());
alter table public.appointment_events enable row level security;
revoke all on public.appointment_events from public,anon,authenticated;
grant select on public.appointment_events to authenticated;
grant select on public.appointment_events to service_role;
grant select (retained_slot,original_slot,reschedule_count,cancelled_by,cancelled_at,cancellation_reason) on public.appointments to service_role;
create policy appointment_events_staff on public.appointment_events for select to authenticated using(public.is_admin());
create index if not exists appointment_events_record on public.appointment_events(appointment_id,created_at);

alter table public.appointments drop constraint if exists coordinator_available;
alter table public.appointments add constraint coordinator_available exclude using gist ((case when status='scheduled' then slot else retained_slot end) with &&) where (status='scheduled' or retained_slot is not null);
create or replace function public.calendar_items() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'version',a.version,'kind',a.kind,'status',a.status,'title',concat_ws(' · ',p.ref_code,p.title),'start',lower(a.slot),'finish',upper(a.slot),'reservation',lower(case when a.status='scheduled' then a.slot else a.retained_slot end),
 'buyerConfirmed',a.buyer_confirmation,'sellerConfirmed',a.seller_confirmation,'payment',s.payment_status,'preferences',case when public.is_admin() or a.buyer=auth.uid() or a.kind<>'visit' then a.preferences end,
 'history',case when public.is_admin() then (select coalesce(jsonb_agg(jsonb_build_object('action',ev.action,'at',ev.created_at,'actor',ev.actor_role,'details',ev.details::text) order by ev.created_at),'[]') from public.appointment_events ev where ev.appointment_id=a.id) end,
 'admin',case when public.is_admin() then jsonb_build_object('notes',a.notes,'availability',p.visit_availability,'contact',concat_ws(' · ',v.name,v.phone,coalesce(sp.full_name,s.contact_name,p.owner_name),coalesce(sp.phone,s.contact_phone,p.owner_phone))) end)
 order by lower(a.slot) nulls first,a.created_at),'[]')
 from public.appointments a left join public.properties p on p.id=a.property_id left join public.site_visits v on v.id=a.visit_id
 left join public.photo_shoots s on s.id=a.shoot_id left join public.seller_profiles sp on sp.user_id=a.seller
 where public.is_admin() or (public.customer_kind()='buyer' and a.buyer=auth.uid()) or (public.customer_kind()='seller' and a.seller=auth.uid())
$$;
create or replace function public.calendar_action(payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare a public.appointments; who text:=public.customer_kind();op text:=payload->>'action';pid uuid:=(payload->>'property')::uuid;when_at timestamptz:=(payload->>'start')::timestamp at time zone 'Asia/Kolkata';mins int:=(payload->>'minutes')::int;memo text:=left(trim(payload->>'note'),2000);pay uuid;old_status text;old_slot tstzrange;reason text:=left(trim(payload->>'reason'),120);keep_old boolean:=payload->>'keep_original'='yes';
begin
 if op in ('shoot','assistance') and who='seller' then
  if coalesce(length(memo),0)<5 or (pid is not null and not exists(select from public.properties where id=pid and seller_user_id=auth.uid() and deleted_at is null and status='published')) then raise exception 'Check property';end if;
  if op='shoot' then insert into public.photo_shoots(property_id,contact_name,contact_phone,charge,notes) select pid,full_name,phone,999,memo from public.seller_profiles where user_id=auth.uid() returning id into pay;update public.appointments set seller=auth.uid() where shoot_id=pay;
  else insert into public.appointments(kind,seller,property_id,preferences) values(op,auth.uid(),pid,memo);end if;return;
 end if;
 if op in ('propose','block') and (when_at is null or when_at<=now() or mins is null or mins not between 5 and 480) then raise exception 'Invalid time';end if;
 if op='block' and who='admin' then insert into public.appointments(kind,status,slot,notes) values('blocked','scheduled',tstzrange(when_at,when_at+make_interval(mins=>mins)),memo);return;end if;
 select * into strict a from public.appointments where id=(payload->>'id')::uuid and version=(payload->>'version')::uuid for update;
 if who<>'admin' and not coalesce((who='buyer' and auth.uid()=a.buyer) or (who='seller' and auth.uid()=a.seller),false) then raise exception 'Access denied';end if;
 if who<>'admin' and op not in ('confirm','reschedule','withdraw_reschedule','cancel') then raise exception 'Staff only';end if;
 old_status:=a.status;old_slot:=a.slot;
 if op='notes' and who='admin' then a.notes:=memo;
 elsif op='paid' and who='admin' and a.shoot_id is not null then
  insert into public.payments(purpose,photo_shoot_id,amount,method,status,paid_on) select 'photo_shoot',id,charge,'offline','verified',current_date from public.photo_shoots where id=a.shoot_id and payment_status='unpaid' returning id into strict pay;
  update public.photo_shoots set payment_id=pay,payment_status='paid' where id=a.shoot_id;
 elsif a.status in ('completed','cancelled','no_show') then raise exception 'Closed';
 elsif op='withdraw_reschedule' and a.status='reschedule_requested' then
  if who<>'admin' and (select e.actor_id from public.appointment_events e where e.appointment_id=a.id and e.action='reschedule' order by e.created_at desc limit 1) is distinct from auth.uid() then raise exception 'Only requester can withdraw';end if;
  if a.original_slot is null or lower(a.original_slot)<=now() or exists(select 1 from public.appointments other where other.id<>a.id and (case when other.status='scheduled' then other.slot else other.retained_slot end) && a.original_slot) then raise exception 'Original appointment is unavailable';end if;
  a.slot:=a.original_slot;a.status:='proposed';a.buyer_confirmation:=null;a.seller_confirmation:=null;
  -- Retain any existing reservation until both parties confirm the restored time.
 elsif op='propose' and who='admin' and a.kind<>'blocked' then
  a.slot:=tstzrange(when_at,when_at+make_interval(mins=>mins));
  if exists(select 1 from public.appointments other where other.id<>a.id and (case when other.status='scheduled' then other.slot else other.retained_slot end) && a.slot) then raise exception 'Schedule conflict';end if;
  -- A tentative replacement never releases the retained original reservation.
  a.status:='proposed';a.buyer_confirmation:=null;a.seller_confirmation:=null;
 elsif op='reschedule' and a.status in ('proposed','awaiting_confirmation','scheduled') then
  if payload->>'keep_original' not in ('yes','no') or coalesce(length(memo),0)<5 then raise exception 'Explain new timing and original availability';end if;
  a.original_slot:=coalesce(a.original_slot,a.slot);a.reschedule_count:=a.reschedule_count+1;
 if keep_old and a.status='scheduled' then a.retained_slot:=a.slot;else a.retained_slot:=null;end if;
  a.status:='reschedule_requested';a.buyer_confirmation:=null;a.seller_confirmation:=null;a.preferences:=concat_ws(' · ',a.preferences,memo);
 elsif op in ('confirm','buyer','seller') and a.status in ('proposed','awaiting_confirmation') then
  if (who='buyer' or op='buyer') and a.kind='visit' then a.buyer_confirmation:=case when who='admin' then 'manual' else 'account' end;
  elsif who='seller' or op='seller' then a.seller_confirmation:=case when who='admin' then 'manual' else 'account' end;else raise exception 'Invalid party';end if;a.status:='awaiting_confirmation';
 elsif op='schedule' and who='admin' and a.status='awaiting_confirmation' and lower(a.slot)>now() then
  if a.seller_confirmation is null or (a.kind='visit' and a.buyer_confirmation is null) then raise exception 'Confirm participants';end if;
  a.status:='scheduled';a.retained_slot:=null;
 elsif op='cancel' then
  if reason not in ('Change in availability','No longer interested','Property no longer available','Personal reasons','Scheduling conflict','Other') or (reason='Other' and coalesce(length(memo),0)<5) then raise exception 'Cancellation reason required';end if;
  a.status:='cancelled';a.cancelled_by:=auth.uid();a.cancelled_at:=now();a.cancellation_reason:=reason;a.retained_slot:=null;
 elsif op in ('completed','no_show') and who='admin' and (a.status='scheduled' or a.kind='assistance') then a.status:=op;
 else raise exception 'Invalid transition';end if;
 update public.appointments set status=a.status,slot=a.slot,retained_slot=a.retained_slot,original_slot=a.original_slot,reschedule_count=a.reschedule_count,cancelled_by=a.cancelled_by,cancelled_at=a.cancelled_at,cancellation_reason=a.cancellation_reason,buyer_confirmation=a.buyer_confirmation,seller_confirmation=a.seller_confirmation,notes=a.notes,preferences=a.preferences,version=gen_random_uuid() where id=a.id;
 if op not in ('notes') then insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details) values(a.id,auth.uid(),who,op,jsonb_build_object('from',old_status,'to',a.status,'previous_slot',old_slot,'new_slot',a.slot,'reason',reason,'notes',memo,'retained_slot',a.retained_slot));end if;
 update public.site_visits set status=case a.status when 'scheduled' then 'confirmed' when 'completed' then 'completed' when 'cancelled' then 'cancelled' when 'no_show' then 'cancelled' when 'reschedule_requested' then 'rescheduled' else 'requested' end,confirmed_date=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::date end,confirmed_time=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::time::text end where id=a.visit_id;
 update public.photo_shoots set status=case when a.status in ('scheduled','cancelled','completed') then a.status when a.status='no_show' then 'cancelled' else 'requested' end,scheduled_date=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::date end,scheduled_time=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::time::text end where id=a.shoot_id;
end $$;
revoke execute on function public.calendar_items(),public.calendar_action(jsonb) from public,anon;
grant execute on function public.calendar_items(),public.calendar_action(jsonb) to authenticated;
commit;
