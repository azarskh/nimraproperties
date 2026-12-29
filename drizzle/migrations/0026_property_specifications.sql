begin;

create function public.valid_listing_specifications(category text, purpose text, specifications jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(specifications) <> 'object' then false else not exists (
    select 1 from jsonb_each(specifications) as x(key, val)
    where not coalesce(case
      when key in ('balconies','bathrooms','parking_spaces') then category <> 'plot'
        and jsonb_typeof(val) = 'number' and (val #>> '{}') ~ '^(0|[1-9][0-9]{0,2})$'
      when key = 'notice_months' then purpose in ('rent','lease')
        and jsonb_typeof(val) = 'number' and (val #>> '{}') ~ '^(0|[1-9][0-9]{0,2})$'
      when key = 'available_from' then jsonb_typeof(val) = 'string'
        and (val #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        and pg_input_is_valid(val #>> '{}', 'date')
      when key in ('availability_note','maintenance_note','property_rules') then
        (key <> 'property_rules' or (category = 'residential' and purpose in ('rent','lease')))
        and jsonb_typeof(val) = 'string' and length(val #>> '{}') between 1 and 500
      else false end, false)
  ) end;
$$;

alter table public.properties
  drop constraint public_terms_keys,
  add constraint public_terms_keys check (
    jsonb_typeof(listing_terms) = 'object'
    and (listing_terms - array[
      'maintenance_frequency', 'maintenance_included', 'agreement_months',
      'lock_months', 'lease_frequency', 'plot_area', 'plot_unit', 'rental_use', 'vastu', 'specifications'
    ]) = '{}'
    and (not (listing_terms ? 'specifications') or
      public.valid_listing_specifications(category, purpose, listing_terms->'specifications'))
    and (not (listing_terms ? 'vastu') or coalesce(
      category <> 'plot' and listing_terms->>'vastu' in (
        'Owner declares Vastu aligned', 'Owner declares not Vastu aligned', 'Not verified by owner'
      ), false))
    and (
      not (listing_terms ? 'rental_use') or (
        category = 'residential' and purpose in ('rent', 'lease')
        and jsonb_typeof(listing_terms->'rental_use') = 'object'
        and ((listing_terms->'rental_use') - array[
          'cooking_policy', 'pet_policy', 'smoking_policy', 'maximum_occupants', 'occupancy'
        ]) = '{}'
        and (not (listing_terms->'rental_use' ? 'occupancy') or (
          jsonb_typeof(listing_terms#>'{rental_use,occupancy}') = 'array'
          and '["No preference","Family","Shared occupancy / bachelors","Working professionals","Students","Couples"]'::jsonb
            @> (listing_terms#>'{rental_use,occupancy}')
          and (not ((listing_terms#>'{rental_use,occupancy}') ? 'No preference')
            or listing_terms#>'{rental_use,occupancy}' = '["No preference"]'::jsonb)
        ))
        and (not (listing_terms->'rental_use' ? 'cooking_policy')
          or coalesce(listing_terms#>>'{rental_use,cooking_policy}' in (
            'No cooking restrictions', 'Vegetarian cooking only',
            'Vegetarian and non-vegetarian cooking allowed'
          ), false))
        and (not (listing_terms->'rental_use' ? 'pet_policy')
          or coalesce(listing_terms#>>'{rental_use,pet_policy}' in ('Allowed', 'Not allowed', 'Discuss with owner'), false))
        and (not (listing_terms->'rental_use' ? 'smoking_policy')
          or coalesce(listing_terms#>>'{rental_use,smoking_policy}' in ('Allowed', 'Not allowed'), false))
        and (not (listing_terms->'rental_use' ? 'maximum_occupants')
          or coalesce(jsonb_typeof(listing_terms#>'{rental_use,maximum_occupants}') = 'number'
            and (listing_terms#>>'{rental_use,maximum_occupants}') ~ '^[1-9][0-9]*$', false))
      )
    )
  );

commit;
