begin;

-- 0017 was applied through the Supabase SQL Editor before its first event test.
-- Use positional parameters to avoid PL/pgSQL's column/argument ambiguity.
create or replace function public.emit_admin_notification(event_key text, event_type text, entity_type text, entity_id uuid, title text, description text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admin_notifications (recipient_id, event_key, event_type, entity_type, entity_id, title, description)
  select distinct r.user_id, $1, $2, $3, $4, left($5, 160), left($6, 500)
  from public.user_roles r where r.role in ('admin', 'staff')
  on conflict do nothing;
end $$;

revoke all on function public.emit_admin_notification(text,text,text,uuid,text,text) from public, anon, authenticated;

commit;
