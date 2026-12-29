begin;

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
 if who<>'admin' and op not in ('confirm','decline','reschedule','withdraw_reschedule','cancel') then raise exception 'Staff only';end if;
 old_status:=a.status;old_slot:=a.slot;
 if op='notes' and who='admin' then a.notes:=memo;
 elsif op='paid' and who='admin' and a.shoot_id is not null then
  insert into public.payments(purpose,photo_shoot_id,amount,method,status,paid_on) select 'photo_shoot',id,charge,'offline','verified',current_date from public.photo_shoots where id=a.shoot_id and payment_status='unpaid' returning id into strict pay;
  update public.photo_shoots set payment_id=pay,payment_status='paid' where id=a.shoot_id;
 elsif a.status in ('completed','cancelled','no_show') then raise exception 'Closed';
 elsif op='withdraw_reschedule' and a.status='reschedule_requested' and a.buyer_confirmation is distinct from 'declined' and a.seller_confirmation is distinct from 'declined' then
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
  if coalesce(payload->>'keep_original','') not in ('yes','no') or coalesce(length(memo),0)<5 then raise exception 'Explain new timing and original availability';end if;
  a.original_slot:=case when a.status='scheduled' then a.slot else coalesce(a.original_slot,a.slot) end;a.reschedule_count:=a.reschedule_count+1;
 if not keep_old then a.retained_slot:=null; elsif a.status='scheduled' then a.retained_slot:=a.slot; end if;
  a.status:='reschedule_requested';a.buyer_confirmation:=null;a.seller_confirmation:=null;a.preferences:=concat_ws(' · ',a.preferences,memo);
 elsif op='decline' and a.status in ('proposed','awaiting_confirmation')
   and a.slot is not null and lower(a.slot)>now() then
  if coalesce(length(memo),0)<5 then raise exception 'Decline reason required';end if;
  if who='buyer' and a.kind='visit' and a.buyer_confirmation is null then
   a.buyer_confirmation:='declined';
  elsif who='seller' and a.seller_confirmation is null then
   a.seller_confirmation:='declined';
  else raise exception 'Only an unconfirmed participant can decline';end if;
  a.status:='reschedule_requested';
  a.preferences:=concat_ws(' · ',a.preferences,memo);
 elsif op in ('confirm','buyer','seller') and a.status in ('proposed','awaiting_confirmation') then
  if (who='buyer' or op='buyer') and a.kind='visit' then a.buyer_confirmation:=case when who='admin' then 'manual' else 'account' end;
  elsif who='seller' or op='seller' then a.seller_confirmation:=case when who='admin' then 'manual' else 'account' end;else raise exception 'Invalid party';end if;a.status:='awaiting_confirmation';
 elsif op='schedule' and who='admin' and a.status='awaiting_confirmation' and lower(a.slot)>now() then
  if a.seller_confirmation is null or (a.kind='visit' and a.buyer_confirmation is null) then raise exception 'Confirm participants';end if;
  a.status:='scheduled';a.retained_slot:=null;
 elsif op='cancel' then
  if coalesce(reason,'') not in ('Change in availability','No longer interested','Property no longer available','Personal reasons','Scheduling conflict','Other') or (reason='Other' and coalesce(length(memo),0)<5) then raise exception 'Cancellation reason required';end if;
  a.status:='cancelled';a.cancelled_by:=auth.uid();a.cancelled_at:=now();a.cancellation_reason:=reason;a.retained_slot:=null;
 elsif op in ('completed','no_show') and who='admin' and (a.status='scheduled' or a.kind='assistance') then a.status:=op;
 else raise exception 'Invalid transition';end if;
 update public.appointments set status=a.status,slot=a.slot,retained_slot=a.retained_slot,original_slot=a.original_slot,reschedule_count=a.reschedule_count,cancelled_by=a.cancelled_by,cancelled_at=a.cancelled_at,cancellation_reason=a.cancellation_reason,buyer_confirmation=a.buyer_confirmation,seller_confirmation=a.seller_confirmation,notes=a.notes,preferences=a.preferences,version=gen_random_uuid() where id=a.id;
 if op not in ('notes') then insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details) values(a.id,auth.uid(),who,op,jsonb_build_object('from',old_status,'to',a.status,'previous_slot',old_slot,'new_slot',a.slot,'reason',reason,'notes',memo,'retained_slot',a.retained_slot));end if;
 update public.site_visits set status=case a.status when 'scheduled' then 'confirmed' when 'completed' then 'completed' when 'cancelled' then 'cancelled' when 'no_show' then 'cancelled' when 'reschedule_requested' then 'rescheduled' else 'requested' end,confirmed_date=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::date end,confirmed_time=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::time::text end where id=a.visit_id;
 update public.photo_shoots set status=case when a.status in ('scheduled','cancelled','completed') then a.status when a.status='no_show' then 'cancelled' else 'requested' end,scheduled_date=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::date end,scheduled_time=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::time::text end where id=a.shoot_id;
end $$;

create or replace function public.notify_appointment_event() returns trigger language plpgsql security definer set search_path = '' as $$
declare appointment_kind text;
begin
  -- Admin actions remain in the appointment history without adding noise to the bell.
  if new.actor_role = 'admin' or new.action not in ('reschedule', 'cancel', 'confirm', 'withdraw_reschedule', 'decline') then return new; end if;
  select kind into appointment_kind from public.appointments where id = new.appointment_id;
  perform public.emit_admin_notification('appointment_event:' || new.id, 'appointment_' || new.action,
    case when appointment_kind = 'visit' then 'visit' else 'shoot' end, new.appointment_id, case when appointment_kind = 'visit' then 'Site visit updated' else 'Service appointment updated' end,
    'A participant updated an appointment.');
  return new;
end $$;

commit;
