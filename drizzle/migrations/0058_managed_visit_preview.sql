begin;

create function public.preview_managed_visit(itinerary uuid[]) returns jsonb
language sql stable security definer set search_path='' as $$
  with valid as (
    select itinerary as ids where array_ndims(itinerary)=1
      and cardinality(itinerary) between 1 and 3
      and cardinality(itinerary)=(select count(distinct id) from unnest(itinerary) id)
  ), stops as (
    select p.id,i.position,d.distance_km,public.property_visit_quote(p.id) as quote
    from valid cross join unnest(valid.ids) with ordinality i(id,position)
    join public.properties p on p.id=i.id and p.status='published' and p.deleted_at is null
    left join public.verified_property_distances d on d.property_id=p.id and d.invalidated_at is null
  ), totals as (
    select count(*) as stop_count, count(distance_km) as verified_count,
      bool_or(quote->>'status'='custom_quote') as custom,
      (array_agg((quote->>'fee_paise')::integer order by distance_km desc nulls last,
        (quote->>'fee_paise')::integer desc nulls first))[1] as fee,
      jsonb_agg(jsonb_build_object('id',id,'distance_km',distance_km) order by position) as stops
    from stops
  )
  select jsonb_build_object(
    'status',case when verified_count<>stop_count then 'unverified'
      when custom or fee is null then 'custom_quote' else 'priced' end,
    'fee_paise',case when verified_count=stop_count and not custom then fee end,
    'origin_label',s.origin_label,'stops',totals.stops)
  from totals cross join public.visit_operations_settings s
  where s.id=1 and stop_count=cardinality(itinerary) and stop_count>0;
$$;
revoke execute on function public.preview_managed_visit(uuid[]) from public;
grant execute on function public.preview_managed_visit(uuid[]) to anon,authenticated;

commit;
