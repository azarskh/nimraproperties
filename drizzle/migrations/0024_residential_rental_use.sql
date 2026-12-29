begin;

alter table public.properties
  drop constraint public_terms_keys,
  add constraint public_terms_keys check (
    jsonb_typeof(listing_terms) = 'object'
    and (listing_terms - array[
      'maintenance_frequency', 'maintenance_included', 'agreement_months',
      'lock_months', 'lease_frequency', 'plot_area', 'plot_unit', 'rental_use', 'vastu'
    ]) = '{}'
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
