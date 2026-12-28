begin;

-- Visit preferences can change independently of a listing revision. Alert staff
-- only when a seller successfully changes the saved property availability.
create function public.notify_seller_availability() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.customer_kind() = 'seller' then
    perform public.emit_admin_notification(
      'seller_availability:' || new.id || ':' || new.updated_at,
      'seller_availability_changed', 'property', new.id,
      'Seller visit availability changed',
      coalesce(new.ref_code, 'A property') || ' has new seller visit preferences.'
    );
  end if;
  return new;
end $$;

create trigger notify_seller_availability
after update of visit_availability on public.properties
for each row when (old.visit_availability is distinct from new.visit_availability)
execute function public.notify_seller_availability();

commit;
