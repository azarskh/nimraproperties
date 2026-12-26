-- Preserve the current photo arrays and add category/order/cover information alongside them.
alter table public.properties
  add column if not exists photo_metadata jsonb not null default '[]'::jsonb;
grant select (photo_metadata) on public.properties to anon, authenticated;

update public.properties property
set photo_metadata = (
  select coalesce(jsonb_agg(jsonb_build_object(
    'path', photo.path,
    'category', 'Other',
    'position', photo.ordinality - 1,
    'is_cover', photo.ordinality = 1
  ) order by photo.ordinality), '[]'::jsonb)
  from unnest(property.photos) with ordinality as photo(path, ordinality)
)
where jsonb_array_length(property.photo_metadata) = 0 and cardinality(property.photos) > 0;

-- Seller application details are already JSONB, so their photo metadata can be stored
-- without changing the application table or its existing RLS policies.
update public.seller_applications application
set details = coalesce(application.details, '{}'::jsonb) || jsonb_build_object(
  'photo_metadata', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'path', photo.path,
      'category', 'Other',
      'position', photo.ordinality - 1,
      'is_cover', photo.ordinality = 1
    ) order by photo.ordinality), '[]'::jsonb)
    from unnest(application.photo_paths) with ordinality as photo(path, ordinality)
  )
)
where not (coalesce(application.details, '{}'::jsonb) ? 'photo_metadata')
  and cardinality(application.photo_paths) > 0;
