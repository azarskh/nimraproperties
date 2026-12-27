begin;
create table public.property_events (
 property_id uuid references public.properties on delete cascade,
 action text check(action in ('view','share')), event_key uuid, created_at timestamptz default now(),
 primary key(property_id,action,event_key)
);
alter table public.property_events enable row level security;
revoke all on public.property_events from public,anon,authenticated;
create function public.property_activity(pid uuid, event_type text default null, token uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.properties; staff boolean;
begin
 select * into strict p from public.properties where id=pid and deleted_at is null;
 staff:=public.is_admin() or coalesce(p.seller_user_id=auth.uid() and public.customer_kind()='seller',false);
 if p.status<>'published' and not staff then raise exception 'Unavailable';end if;
 if event_type is not null and token is not null and p.status='published' and not staff then
 insert into public.property_events(property_id,action,event_key) values(pid,event_type,token) on conflict do nothing;
 end if;
 return jsonb_build_object('views',(select count(*) from public.property_events where property_id=pid and action='view'),
 'interests',p.interest_count)||case when staff then jsonb_build_object(
 'shares',(select count(*) from public.property_events where property_id=pid and action='share'),
 'saved',(select count(*) from public.buyer_favourites where property_id=pid),
 'enquiries',(select count(*) from public.enquiries where property_id=pid and kind='enquiry')) else '{}'::jsonb end;
end $$;
grant execute on function public.property_activity(uuid,text,uuid) to anon,authenticated;
commit;
