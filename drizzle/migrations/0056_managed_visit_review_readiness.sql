begin;

create function public.managed_visit_access_ready(booking_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.managed_visit_requests r
    join public.appointments a on a.id=r.appointment_id
    where r.appointment_id=booking_id
      and a.seller_confirmation in ('manual','account')
      and cardinality(r.property_ids)=(
        select count(*) from public.managed_visit_stops st
        join public.properties p on p.id=st.property_id
        where st.appointment_id=booking_id and st.access_status='confirmed'
          and a.slot @> st.access_slot and lower(st.access_slot)>now()
          and p.status='published' and p.deleted_at is null
      )
  );
$$;
revoke execute on function public.managed_visit_access_ready(uuid) from public,anon,authenticated;

create or replace function public.managed_visit_terms(appointment uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',s.seeker_terms_version,'text',s.seeker_terms,
    'fee_paise',r.quoted_fee_paise,'proposal_version',a.version)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings s
  where r.appointment_id=appointment and s.id=1
    and s.seeker_terms_version is not null and s.seeker_terms is not null
    and a.status in ('proposed','awaiting_confirmation') and lower(a.slot)>now()
    and r.quote_status='priced'
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid()
      and public.managed_visit_access_ready(appointment)));
$$;

create function public.check_managed_visit_review_readiness() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not public.managed_visit_access_ready(new.appointment_id) then
    raise exception 'Nimra is still coordinating access for this proposal';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_managed_visit_review_readiness() from public,anon,authenticated;
create trigger check_managed_visit_review_readiness before insert on public.managed_visit_acceptances
for each row execute function public.check_managed_visit_review_readiness();

alter function public.accept_managed_visit(uuid,uuid,text,integer) rename to accept_managed_visit_base;
revoke execute on function public.accept_managed_visit_base(uuid,uuid,text,integer) from public,anon,authenticated;

create function public.accept_managed_visit(
  appointment uuid, proposal_version uuid, acknowledged_version text, acknowledged_fee_paise integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare acceptance uuid; booking public.appointments;
begin
  select x.id into acceptance from public.managed_visit_acceptances x
  join public.appointments a on a.id=x.appointment_id
  where x.appointment_id=appointment and x.buyer_id=auth.uid() and public.customer_kind()='buyer'
    and a.status='scheduled' and x.invalidated_at is null and x.proposal_slot=a.slot
    and x.proposal_version=accept_managed_visit.proposal_version
    and x.terms_version=acknowledged_version and x.fee_paise=acknowledged_fee_paise;
  if found then return acceptance;end if;
  acceptance:=public.accept_managed_visit_base(appointment,proposal_version,acknowledged_version,acknowledged_fee_paise);
  if acknowledged_fee_paise=0 or public.managed_visit_has_verified_payment(acceptance) then
    select * into strict booking from public.appointments where id=appointment for update;
    if booking.status='awaiting_confirmation' and booking.buyer_confirmation='account'
      and public.managed_visit_access_ready(appointment) then
      -- The existing appointment triggers still enforce operating rules and reservation conflicts.
      update public.appointments set status='scheduled',retained_slot=null,version=gen_random_uuid()
        where id=appointment;
      update public.site_visits set status='confirmed',
        confirmed_date=(lower(booking.slot) at time zone 'Asia/Kolkata')::date,
        confirmed_time=(lower(booking.slot) at time zone 'Asia/Kolkata')::time::text
        where id=booking.visit_id;
      insert into public.appointment_events(appointment_id,actor_id,actor_role,action,details)
        values(appointment,auth.uid(),'buyer','schedule',
          jsonb_build_object('from',booking.status,'to','scheduled','new_slot',booking.slot,'automatic',true));
    end if;
  end if;
  return acceptance;
end;
$$;
revoke execute on function public.accept_managed_visit(uuid,uuid,text,integer) from public,anon;
grant execute on function public.accept_managed_visit(uuid,uuid,text,integer) to authenticated;

commit;
