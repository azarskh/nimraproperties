begin;
create table public.property_status_requests(
 id uuid primary key default gen_random_uuid(), property_id uuid not null references public.properties(id), seller_id uuid not null references auth.users(id), request_type text not null check(request_type in ('unpublish','archive','sold','rented','restore')), reason text not null, status text not null default 'pending' check(status in ('pending','approved','rejected')), created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid, review_note text);
create unique index one_pending_property_status_request on public.property_status_requests(property_id) where status='pending';
alter table public.property_status_requests enable row level security;
revoke all on public.property_status_requests from public,anon,authenticated;
grant select on public.property_status_requests to authenticated;
grant select on public.property_status_requests to service_role;
create policy property_status_request_read on public.property_status_requests for select to authenticated using(public.is_admin() or seller_id=auth.uid());
create function public.request_property_status(pid uuid, requested text, reason text) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.properties;rid uuid;
begin
 if public.customer_kind()<>'seller' or length(trim(reason))<5 or requested not in ('unpublish','archive','sold','rented','restore') then raise exception 'Invalid request';end if;
 select * into strict p from public.properties where id=pid and seller_user_id=auth.uid() for update;
 if (requested='restore' and p.status<>'archived') or (requested<>'restore' and p.status<>'published') then raise exception 'Invalid property state';end if;
 if requested='sold' and p.purpose<>'sell' or requested='rented' and p.purpose='sell' then raise exception 'Invalid purpose';end if;
 insert into public.property_status_requests(property_id,seller_id,request_type,reason) values(pid,auth.uid(),requested,left(trim(reason),1000)) returning id into rid;
 if requested<>'restore' then update public.properties set status='archived' where id=pid;end if;
 return rid;
end $$;
revoke execute on function public.request_property_status(uuid,text,text) from public,anon;
grant execute on function public.request_property_status(uuid,text,text) to authenticated;
create function public.review_property_status(rid uuid, decision text, note text) returns void language plpgsql security definer set search_path='' as $$
declare r public.property_status_requests;p public.properties;
begin
 if not public.is_admin() or decision not in ('approved','rejected') then raise exception 'Staff only';end if;
 select * into strict r from public.property_status_requests where id=rid and status='pending' for update;
 select * into strict p from public.properties where id=r.property_id for update;
 if decision='approved' then
  if r.request_type='restore' then update public.properties set status='draft',deleted_at=null where id=p.id;
  elsif r.request_type='unpublish' then update public.properties set status='draft' where id=p.id;
  else update public.properties set status=r.request_type where id=p.id;end if;
 elsif r.request_type<>'restore' then update public.properties set status='draft' where id=p.id;end if;
 update public.property_status_requests set status=decision,reviewed_at=now(),reviewed_by=auth.uid(),review_note=left(note,1000) where id=rid;
end $$;
revoke execute on function public.review_property_status(uuid,text,text) from public,anon;
grant execute on function public.review_property_status(uuid,text,text) to authenticated;
create function public.resolve_unavailable_appointments() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status='published' and new.status<>'published' then
  with changed as (
   update public.appointments set status='cancelled',retained_slot=null,cancelled_at=now(),cancelled_by=auth.uid(),cancellation_reason='Property no longer available',version=gen_random_uuid()
   where property_id=new.id and status in ('requested','proposed','awaiting_confirmation','reschedule_requested','scheduled')
   returning id,visit_id,shoot_id
  ), logged as (
   insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
   select id,auth.uid(),case when public.is_admin() then 'admin' else 'seller' end,'cancel',jsonb_build_object('reason','Property no longer available','property',new.ref_code) from changed returning appointment_id
  ), visits as (
   update public.site_visits set status='cancelled' where id in (select visit_id from changed where visit_id is not null) returning id
  )
  update public.photo_shoots set status='cancelled' where id in (select shoot_id from changed where shoot_id is not null);
 end if;
 return new;
end $$;
create trigger resolve_property_appointments after update of status on public.properties for each row execute function public.resolve_unavailable_appointments();
commit;
