begin;

create function public.property_discovery_type(category text, property_type text, bhk text) returns text
language sql immutable set search_path='' as $$
  select case
    when category='plot' then 'Plot/Land'
    when category='commercial' then 'Commercial Property'
    when category is distinct from 'residential' then null
    when property_type ~* '(house|villa|bungalow)' then 'Independent House'
    when home='1RK' then '1 RK'
    when home='1BHK' then '1 BHK'
    when home='2BHK' then '2 BHK'
    when home ~ '^([3-9]|[1-9][0-9]+)\+?BHK' then '3 BHK & above'
  end from (
    select regexp_replace(upper(coalesce(nullif(nullif(trim(bhk),''),'Not applicable'),property_type)), '[[:space:]]', '', 'g') home
  ) mapped
$$;
alter table public.properties add column discovery_type text generated always as
  (public.property_discovery_type(category,property_type,bhk)) stored;
grant select(discovery_type) on public.properties to anon,authenticated;
create index properties_discovery_type_idx on public.properties(discovery_type) where status='published' and deleted_at is null;

-- A derived search value must not invalidate existing private review capabilities.
create or replace function public.concierge_listing_hash(p public.properties) returns bytea
language sql stable set search_path='' as $$
  select sha256(convert_to((to_jsonb(p) - array['updated_at','status','published_at','featured','interest_count','discovery_type'])::text,'UTF8'))
$$;

create or replace function public.admin_concierge_matches(requirement uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  with r as (select criteria c from public.concierge_requirements where id=requirement and public.is_admin()),
  eligible as (
    select p.*, array_remove(array[
      case when jsonb_array_length(coalesce(c->'categories','[]'))>0 and not (c->'categories' ? p.category) then 'Different category' end,
      case when jsonb_array_length(coalesce(c->'types','[]'))>0 and not (c->'types' ? p.property_type or coalesce(c->'types' ? p.discovery_type,false)) then 'Different property type' end,
      case when p.category='residential' and jsonb_array_length(coalesce(c->'bhk','[]'))>0
        and not coalesce(c->'bhk' ? p.bhk,false) then 'Different or unspecified configuration' end,
      case when jsonb_array_length(coalesce(c->'localities','[]'))>0 and not exists(
        select 1 from jsonb_array_elements_text(c->'localities') x where lower(trim(x))=lower(p.locality)
      ) then case when exists(select 1 from jsonb_array_elements_text(c->'flexible_localities') x
        where lower(trim(x))=lower(p.locality)) then 'Flexible nearby locality' else 'Other locality' end end,
      case when p.price<=0 or (c->>'min_price')::numeric>p.price
        or (c->>'max_price')::numeric<p.price then 'Outside budget or price unavailable' end,
      case when c ? 'min_area' and coalesce(p.carpet_area,p.builtup_area,0)<(c->>'min_area')::numeric
        then 'Area below preference or unknown' end,
      case when c ? 'furnishing' and nullif(c->>'furnishing','') is distinct from p.furnishing
        then 'Furnishing differs or is unspecified' end,
      case when c ? 'available_by' then 'Confirm availability date' end
    ],null) as reasons
    from public.properties p cross join r where p.status='published' and p.deleted_at is null
      and p.slug not like 'demo-%' and p.purpose=c->>'purpose'
  ), ranked as (
    select id,ref_code,title,locality,price,property_type,bhk,reasons,cardinality(reasons) as deviations
    from eligible order by cardinality(reasons),published_at desc nulls last,id limit 60
  )
  select coalesce(jsonb_agg(to_jsonb(ranked)),'[]'::jsonb) from ranked
$$;

commit;
