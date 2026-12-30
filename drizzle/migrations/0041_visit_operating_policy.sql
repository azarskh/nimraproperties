begin;

-- At Batch 1 cutover, all new requests enter the managed booking path.
-- Existing appointments and staff lifecycle actions remain available.
revoke insert on public.site_visits from anon, authenticated;

create function public.visit_operating_policy() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'opens_at',opens_at,'closes_at',closes_at,'working_days',working_days,
    'visit_minutes',visit_minutes,'travel_buffer_minutes',travel_buffer_minutes,
    'advance_days',advance_days,'minimum_notice_minutes',minimum_notice_minutes,
    'same_day_payment_minutes',same_day_payment_minutes,
    'fee_through_10',fee_through_10,'fee_through_15',fee_through_15,
    'fee_through_20',fee_through_20,'fee_through_25',fee_through_25,'fee_through_30',fee_through_30)
  from public.visit_operations_settings where id=1 and public.is_admin();
$$;
create function public.save_visit_operating_policy(policy jsonb) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if jsonb_typeof(policy) is distinct from 'object' then raise exception 'Invalid operating policy';end if;
  update public.visit_operations_settings set
    opens_at=(policy->>'opens_at')::time,closes_at=(policy->>'closes_at')::time,
    working_days=array(select value::smallint from jsonb_array_elements_text(policy->'working_days')),
    visit_minutes=(policy->>'visit_minutes')::integer,
    travel_buffer_minutes=(policy->>'travel_buffer_minutes')::integer,
    advance_days=(policy->>'advance_days')::integer,
    minimum_notice_minutes=(policy->>'minimum_notice_minutes')::integer,
    same_day_payment_minutes=(policy->>'same_day_payment_minutes')::integer,
    fee_through_10=(policy->>'fee_through_10')::integer,
    fee_through_15=(policy->>'fee_through_15')::integer,
    fee_through_20=(policy->>'fee_through_20')::integer,
    fee_through_25=(policy->>'fee_through_25')::integer,
    fee_through_30=(policy->>'fee_through_30')::integer where id=1;
end;
$$;
revoke execute on function public.visit_operating_policy(),public.save_visit_operating_policy(jsonb) from public,anon;
grant execute on function public.visit_operating_policy(),public.save_visit_operating_policy(jsonb) to authenticated;



create or replace function public.managed_visit_itinerary(appointment uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'appointment_id',r.appointment_id,'position',st.position,'reference',st.property_reference,
    'title',st.listing_title,'locality',st.locality,
    'admin_access',case when public.is_admin() then jsonb_build_object(
      'name',coalesce(profile.full_name,c.full_name,p.owner_name),
      'phone',coalesce(profile.phone,c.phone,p.owner_phone),
      'email',coalesce(profile.email,c.email,p.owner_email),
      'availability',p.visit_availability
    ) end,'start',lower(st.access_slot),
    'finish',upper(st.access_slot),'access_status',st.access_status,'access_version',st.access_version,
    'status',a.status,'duration_minutes',cardinality(r.property_ids)*cfg.visit_minutes
      +(cardinality(r.property_ids)-1)*cfg.travel_buffer_minutes,'grouping_approved',r.grouping_reviewed_at is not null,
    'quote_status',case when public.customer_kind()<>'seller' then r.quote_status end,
    'fee_paise',case when public.customer_kind()<>'seller' then r.quoted_fee_paise end
  ) order by a.created_at desc,st.position),'[]'::jsonb)
  from public.managed_visit_requests r
  join public.appointments a on a.id=r.appointment_id
  cross join public.visit_operations_settings cfg
  join public.managed_visit_stops st on st.appointment_id=r.appointment_id
  join public.properties p on p.id=st.property_id
  left join public.seller_profiles profile on profile.user_id=p.seller_user_id
  left join public.seller_contacts c on c.id=p.seller_contact_id
  where (appointment is null or r.appointment_id=appointment)
    and (public.is_admin() or (public.customer_kind()='buyer' and r.buyer_id=auth.uid())
      or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()));
$$;

commit;
