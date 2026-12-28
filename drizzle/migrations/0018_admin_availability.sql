begin;

-- Keep blocked periods in the shared appointment calendar. Cancelling a block
-- releases its reservation while retaining its original timing and events.
create function public.manage_admin_block(block_id uuid, action text, local_start timestamp, minutes integer, reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare block public.appointments; start_at timestamptz; details text := left(trim(reason), 500); previous_slot tstzrange;
begin
  if not public.is_admin() then raise exception 'Staff only'; end if;
  if action not in ('create', 'edit', 'remove') then raise exception 'Invalid action'; end if;
  if action in ('create', 'edit') then
    if local_start is null or minutes is null or minutes not between 5 and 1440 then raise exception 'Invalid time'; end if;
    start_at := local_start at time zone 'Asia/Kolkata';
    if start_at <= now() then raise exception 'Choose a future time'; end if;
  end if;
  if action = 'create' then
    insert into public.appointments(kind,status,slot,notes) values('blocked','scheduled',tstzrange(start_at,start_at+make_interval(mins=>minutes)),details)
      returning * into block;
  else
    select * into strict block from public.appointments where id=block_id and kind='blocked' and status='scheduled' for update;
    previous_slot := block.slot;
    if action = 'edit' then
      update public.appointments set slot=tstzrange(start_at,start_at+make_interval(mins=>minutes)),notes=details,version=gen_random_uuid()
        where id=block.id returning * into block;
    else
      update public.appointments set status='cancelled',version=gen_random_uuid() where id=block.id returning * into block;
    end if;
  end if;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(block.id,auth.uid(),'admin','block_'||action,jsonb_build_object('previous_slot',previous_slot,'new_slot',block.slot,'reason',details));
  return block.id;
end $$;
revoke execute on function public.manage_admin_block(uuid,text,timestamp,integer,text) from public,anon;
grant execute on function public.manage_admin_block(uuid,text,timestamp,integer,text) to authenticated;

commit;
