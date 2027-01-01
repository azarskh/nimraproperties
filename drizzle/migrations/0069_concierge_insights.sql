begin;

alter table public.property_events add column viewer_account_id uuid references auth.users(id) on delete set null;

create or replace function public.property_activity(pid uuid, event_type text default null, token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.properties; staff boolean;
begin
 select * into strict p from public.properties where id=pid and deleted_at is null;
 staff:=public.is_admin() or coalesce(p.seller_user_id=auth.uid() and public.customer_kind()='seller',false);
 if p.status<>'published' and not staff then raise exception 'Unavailable';end if;
 if event_type in ('view','share') and token is not null and p.status='published'
   and p.slug not like 'demo-%' and not staff and public.customer_kind()<>'locked' then
   insert into public.property_events(property_id,action,event_key,viewer_account_id)
     values(pid,event_type,token,case when event_type='view' and public.customer_kind()='buyer' then auth.uid() end)
     on conflict do nothing;
 end if;
 return jsonb_build_object('views',(select count(*) from public.property_events where property_id=pid and action='view'),
   'interests',p.interest_count)||case when staff then jsonb_build_object(
   'shares',(select count(*) from public.property_events where property_id=pid and action='share'),
   'saved',(select count(*) from public.buyer_favourites where property_id=pid),
   'enquiries',(select count(*) from public.enquiries where property_id=pid and kind='enquiry'),
   'signed_in_viewers',(select count(distinct viewer_account_id) from public.property_events where property_id=pid and action='view'),
   'confirmed_visits',(select count(distinct a.id) from public.appointments a where a.kind='visit'
     and a.status='scheduled' and lower(a.slot)>now() and (a.property_id=pid or exists(
       select 1 from public.managed_visit_stops s where s.appointment_id=a.id and s.property_id=pid))),
   'visited_stops',(select count(*) from public.concierge_stop_outcomes s
     join public.appointments a on a.id=s.appointment_id where s.property_id=pid
     and s.outcome='visited' and a.status='completed'),
   'active_deals',(select count(*) from public.concierge_deals where property_id=pid
     and status in ('awaiting_agreement','agreement_recorded')),
   'successful_deals',(select count(*) from public.concierge_deals where property_id=pid and status='closed')
 ) else '{}'::jsonb end;
end
$$;

commit;
