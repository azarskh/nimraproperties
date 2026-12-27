begin;
create table public.appointments (
 id uuid primary key default gen_random_uuid(),
 visit_id uuid unique references public.site_visits,
 shoot_id uuid unique references public.photo_shoots,
 property_id uuid references public.properties,
 buyer uuid references public.buyer_profiles,
 seller uuid references public.seller_profiles,
 kind text not null check(kind in ('visit','shoot','assistance','blocked')),
 status text not null default 'requested' check(status in ('requested','proposed','awaiting_confirmation','scheduled','reschedule_requested','completed','cancelled','no_show')),
 preferences text, notes text, buyer_confirmation text, seller_confirmation text,
 slot tstzrange, version uuid default gen_random_uuid(), created_at timestamptz default now(),
 constraint coordinator_available exclude using gist (slot with &&) where(status='scheduled'),
 check(status<>'scheduled' or (slot is not null and (kind='blocked' or
 (seller_confirmation is not null and (kind<>'visit' or buyer_confirmation is not null)))))
);
alter table public.appointments enable row level security;
revoke all on public.appointments from anon,authenticated,public;
create function public.capture_request() returns trigger language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
 select seller_user_id into owner_id from public.properties where id=new.property_id and status='published' and deleted_at is null;
 if tg_table_name='site_visits' then
 if not found or new.confirmed_time is not null then raise exception 'Invalid request';end if;
 insert into public.appointments(kind,visit_id,property_id,seller,buyer,preferences)
 values('visit',new.id,new.property_id,owner_id,case when public.customer_kind()='buyer' then auth.uid() end,concat_ws(' ',new.requested_date,new.requested_time,new.message));
 else
 insert into public.appointments(kind,shoot_id,property_id,seller,preferences)
 values('shoot',new.id,new.property_id,coalesce(owner_id,(select owner_user_id from public.seller_applications where id=new.application_id)),new.notes);
 end if;
 return new;
end $$;
create trigger visit_request after insert on public.site_visits for each row execute function public.capture_request();
create trigger shoot_request after insert on public.photo_shoots for each row execute function public.capture_request();
insert into public.appointments(kind,visit_id,property_id,seller,preferences,status,slot,buyer_confirmation,seller_confirmation)
 select 'visit',v.id,v.property_id,p.seller_user_id,concat_ws(' ',v.requested_date,v.requested_time,v.message),
 case v.status when 'confirmed' then 'scheduled' when 'rescheduled' then 'reschedule_requested' else v.status end,
 case when v.status='confirmed' then tstzrange((v.confirmed_date+v.confirmed_time::time) at time zone 'Asia/Kolkata', (v.confirmed_date+v.confirmed_time::time) at time zone 'Asia/Kolkata'+interval '30 minutes') end,
 case when v.status='confirmed' then 'legacy' end,case when v.status='confirmed' then 'legacy' end
 from public.site_visits v left join public.properties p on p.id=v.property_id;
insert into public.appointments(kind,shoot_id,property_id,seller,preferences,status,slot,seller_confirmation)
 select 'shoot',s.id,s.property_id,coalesce(p.seller_user_id,a.owner_user_id),s.notes,s.status,
 case when s.status='scheduled' then tstzrange((s.scheduled_date+s.scheduled_time::time) at time zone 'Asia/Kolkata',(s.scheduled_date+s.scheduled_time::time) at time zone 'Asia/Kolkata'+interval '60 minutes') end,
 case when s.status='scheduled' then 'legacy' end
 from public.photo_shoots s left join public.properties p on p.id=s.property_id left join public.seller_applications a on a.id=s.application_id;
create function public.calendar_items() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',a.id,'version',a.version,'kind',a.kind,'status',a.status,'title',concat_ws(' · ',p.ref_code,p.title),'start',lower(a.slot),'finish',upper(a.slot),
 'buyerConfirmed',a.buyer_confirmation,'sellerConfirmed',a.seller_confirmation,'payment',s.payment_status,
 'preferences',case when public.is_admin() or a.buyer=auth.uid() or a.kind<>'visit' then a.preferences end,
 'admin',case when public.is_admin() then jsonb_build_object('notes',a.notes,'availability',p.visit_availability,'contact',concat_ws(' · ',v.name,v.phone,coalesce(sp.full_name,s.contact_name,p.owner_name),coalesce(sp.phone,s.contact_phone,p.owner_phone))) end)
 order by lower(a.slot) nulls first,a.created_at),'[]')
 from public.appointments a left join public.properties p on p.id=a.property_id left join public.site_visits v on v.id=a.visit_id
 left join public.photo_shoots s on s.id=a.shoot_id left join public.seller_profiles sp on sp.user_id=a.seller
 where public.is_admin() or (public.customer_kind()='buyer' and a.buyer=auth.uid()) or (public.customer_kind()='seller' and a.seller=auth.uid())
$$;
create function public.calendar_action(payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 a public.appointments; who text:=public.customer_kind(); op text:=payload->>'action';
 pid uuid:=(payload->>'property')::uuid; when_at timestamptz:=(payload->>'start')::timestamp at time zone 'Asia/Kolkata';
 mins int:=(payload->>'minutes')::int; memo text:=left(trim(payload->>'note'),2000); pay uuid;
begin
 if op in ('shoot','assistance') and who='seller' then
 if coalesce(length(memo),0)<5 or (pid is not null and not exists(select from public.properties where id=pid and seller_user_id=auth.uid() and deleted_at is null)) then raise exception 'Check property'; end if;
 if op='shoot' then
 insert into public.photo_shoots(property_id,contact_name,contact_phone,charge,notes)
 select pid,full_name,phone,999,memo from public.seller_profiles where user_id=auth.uid() returning id into pay;
 update public.appointments set seller=auth.uid() where shoot_id=pay;
 else
 insert into public.appointments(kind,seller,property_id,preferences) values(op,auth.uid(),pid,memo);
 end if;
 return;
 end if;
 if op in ('propose','block') and (when_at is null or when_at<=now() or mins is null or mins not between 5 and 480) then raise exception 'Invalid time';end if;
 if op='block' and who='admin' then
 insert into public.appointments(kind,status,slot,notes) values('blocked','scheduled',tstzrange(when_at,when_at+make_interval(mins=>mins)),memo);return;
 end if;
 select * into strict a from public.appointments where id=(payload->>'id')::uuid and version=(payload->>'version')::uuid for update;
 if who<>'admin' and not coalesce((who='buyer' and auth.uid()=a.buyer) or (who='seller' and auth.uid()=a.seller),false) then raise exception 'Access denied';end if;
 if who<>'admin' and op not in ('confirm','reschedule') then raise exception 'Staff only';end if;
 if op='notes' and who='admin' then a.notes:=memo;
 elsif op='paid' and who='admin' and a.shoot_id is not null then
 insert into public.payments(purpose,photo_shoot_id,amount,method,status,paid_on)
 select 'photo_shoot',id,charge,'offline','verified',current_date from public.photo_shoots where id=a.shoot_id and payment_status='unpaid' returning id into strict pay;
 update public.photo_shoots set payment_id=pay,payment_status='paid' where id=a.shoot_id;
 elsif a.status in ('completed','cancelled','no_show') then raise exception 'Closed';
 elsif op='propose' and who='admin' and a.kind<>'blocked' then
 a.slot:=tstzrange(when_at,when_at+make_interval(mins=>mins));
 if exists(select from public.appointments where id<>a.id and status='scheduled' and slot && a.slot) then raise exception 'Schedule conflict';end if;
 a.status:='proposed';a.buyer_confirmation:=null;a.seller_confirmation:=null;
 elsif op='reschedule' and a.status in ('proposed','awaiting_confirmation','scheduled') then
 a.status:='reschedule_requested';a.seller_confirmation:=null;a.buyer_confirmation:=null;
 a.preferences:=concat_ws(' · ',a.preferences,memo);
 elsif op in ('confirm','buyer','seller') and a.status in ('proposed','awaiting_confirmation') then
 if (who='buyer' or op='buyer') and a.kind='visit' then a.buyer_confirmation:=case when who='admin' then 'manual' else 'account' end;
 elsif who='seller' or op='seller' then a.seller_confirmation:=case when who='admin' then 'manual' else 'account' end;
 else raise exception 'Invalid party';end if;
 a.status:='awaiting_confirmation';
 elsif op='schedule' and who='admin' and a.status='awaiting_confirmation' and lower(a.slot)>now() then a.status:='scheduled';
 elsif op='cancel' and who='admin' then a.status:='cancelled';
 elsif op in ('completed','no_show') and who='admin' and (a.status='scheduled' or a.kind='assistance') then a.status:=op;
 else raise exception 'Invalid transition';end if;
 update public.appointments set status=a.status,slot=a.slot,buyer_confirmation=a.buyer_confirmation,seller_confirmation=a.seller_confirmation,notes=a.notes,preferences=a.preferences,version=gen_random_uuid() where id=a.id;
 update public.site_visits set status=case a.status when 'scheduled' then 'confirmed' when 'completed' then 'completed' when 'cancelled' then 'cancelled' when 'no_show' then 'cancelled' when 'reschedule_requested' then 'rescheduled' else 'requested' end,
 confirmed_date=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::date end,
 confirmed_time=case when a.status in ('scheduled','completed') then (lower(a.slot) at time zone 'Asia/Kolkata')::time::text end where id=a.visit_id;
 update public.photo_shoots set status=case when a.status in ('scheduled','cancelled','completed') then a.status when a.status='no_show' then 'cancelled' else 'requested' end,
 scheduled_date=(lower(a.slot) at time zone 'Asia/Kolkata')::date,scheduled_time=(lower(a.slot) at time zone 'Asia/Kolkata')::time::text where id=a.shoot_id;
end $$;
revoke execute on function public.calendar_items(),public.calendar_action(jsonb) from public,anon;
grant execute on function public.calendar_items(),public.calendar_action(jsonb) to authenticated;
commit;
