begin;

create function public.my_visit_brokerage() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.customer_kind()='buyer' then coalesce(jsonb_agg(jsonb_build_object(
    'reference',s.reference,'property_reference',s.property_reference,'kind',s.transaction_kind,
    'closed_at',s.closed_at,'fee',s.seeker_fee_paise,'visit_adjustment',s.adjustment_paise,'paid',
    (select coalesce(sum(r.amount_paise),0) from public.brokerage_receipts r where r.settlement_id=s.id and r.payer='seeker')
  ) order by s.closed_at desc),'[]'::jsonb) end
  from public.brokerage_settlements s where s.seeker_id=auth.uid();
$$;
revoke execute on function public.my_visit_brokerage() from public,anon;
grant execute on function public.my_visit_brokerage() to authenticated;

create table public.appointment_followups (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id),
  due_at timestamptz not null,
  note text not null check(length(trim(note)) between 5 and 2000),
  created_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  completed_at timestamptz,
  completed_by uuid references auth.users(id),
  check((completed_at is null)=(completed_by is null))
);
create index appointment_followups_due on public.appointment_followups(due_at) where completed_at is null;
alter table public.appointment_followups enable row level security;
revoke all on public.appointment_followups from public,anon,authenticated;

create function public.add_appointment_followup(appointment uuid, due timestamp, note text) returns uuid
language plpgsql security definer set search_path='' as $$
declare id uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if due is null or coalesce(length(trim(note)),0) not between 5 and 2000
  then raise exception 'Enter a follow-up time and note';end if;
  insert into public.appointment_followups(appointment_id,due_at,note,created_by)
    values(appointment,due at time zone 'Asia/Kolkata',trim(note),auth.uid()) returning appointment_followups.id into id;
  insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
    values(appointment,auth.uid(),'admin','followup_added',jsonb_build_object('followup',id));
  return id;
end;
$$;
create function public.complete_appointment_followup(followup uuid) returns void
language plpgsql security definer set search_path='' as $$
declare appointment uuid;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  update public.appointment_followups set completed_at=now(),completed_by=auth.uid()
    where id=followup and completed_at is null returning appointment_id into appointment;
  if found then
    insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
      values(appointment,auth.uid(),'admin','followup_completed',jsonb_build_object('followup',followup));
  end if;
end;
$$;
create function public.admin_appointment_followups(appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then coalesce(jsonb_agg(jsonb_build_object(
    'id',f.id,'appointment_id',f.appointment_id,'due_at',f.due_at,'note',f.note,'completed_at',f.completed_at,
    'kind',a.kind,'title',coalesce(p.title,'Appointment')
  ) order by f.due_at),'[]'::jsonb) end
  from public.appointment_followups f join public.appointments a on a.id=f.appointment_id
  left join public.properties p on p.id=a.property_id
  where (appointment is not null and f.appointment_id=appointment)
    or (appointment is null and f.completed_at is null and (f.due_at at time zone 'Asia/Kolkata')::date<=(now() at time zone 'Asia/Kolkata')::date);
$$;
create function public.admin_daily_operation_counts() returns jsonb
language sql stable security definer set search_path='' as $$
  select case when public.is_admin() then jsonb_build_object(
    'confirmations',(select count(*) from public.appointments where status in ('proposed','awaiting_confirmation') and lower(slot)>now()),
    'payment_review',(select count(*) from public.managed_visit_payments where state='pending_verification')
      +(select count(*) from public.owner_photoshoot_charges where state='pending_verification'),
    'refunds',(select count(*) from public.managed_visit_refunds where status='pending'),
    'brokerage',coalesce((select sum(s.owner_fee_paise+s.seeker_fee_paise-s.adjustment_paise-
      (select coalesce(sum(amount_paise),0) from public.brokerage_receipts where settlement_id=s.id)) from public.brokerage_settlements s),0),
    'services',(select count(*) from public.owner_service_requests where status in ('new','contacted')),
    'followups',(select count(*) from public.appointment_followups where completed_at is null
      and (due_at at time zone 'Asia/Kolkata')::date<=(now() at time zone 'Asia/Kolkata')::date)
  ) end;
$$;
revoke execute on function public.add_appointment_followup(uuid,timestamp,text),
  public.complete_appointment_followup(uuid),public.admin_appointment_followups(uuid),
  public.admin_daily_operation_counts() from public,anon;
grant execute on function public.add_appointment_followup(uuid,timestamp,text),
  public.complete_appointment_followup(uuid),public.admin_appointment_followups(uuid),
  public.admin_daily_operation_counts() to authenticated;

commit;
