begin;
alter table public.properties
  add column negotiated_price numeric check(negotiated_price >= 0),
  add column deleted_at timestamptz,
  add constraint removed_listing_archived check(deleted_at is null or status='archived');
revoke delete on public.properties from authenticated;
create function public.preserve_listing_identity() returns trigger language plpgsql set search_path='' as $$
begin
  if (new.ref_code,new.id,new.application_id,new.seller_user_id,new.seller_contact_id)
     is distinct from (old.ref_code,old.id,old.application_id,old.seller_user_id,old.seller_contact_id)
  then raise exception 'Listing identity and seller cannot be changed'; end if;
  return new;
end $$;
create trigger preserve_listing_identity before update on public.properties
for each row execute function public.preserve_listing_identity();

-- Extend the existing trigger for all entities, keeping its existing status fields.
create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; act text; chg jsonb;
begin
  if TG_OP = 'DELETE' then r := old; act := 'deleted';
  elsif TG_OP = 'INSERT' then r := new; act := 'created';
  else r := new; act := 'updated';
    if to_jsonb(old)->>'status' is distinct from to_jsonb(new)->>'status' then
      act := 'status_changed';
      chg := jsonb_build_object('from', to_jsonb(old)->>'status', 'to', to_jsonb(new)->>'status');
    end if;
    if TG_TABLE_NAME='properties' then
      if old.deleted_at is distinct from new.deleted_at then
        act := case when new.deleted_at is null then 'restored' else 'moved_to_trash' end;
      end if;
      chg := coalesce(chg,'{}'::jsonb) || jsonb_build_object('fields',
        (select jsonb_agg(k order by k) from jsonb_object_keys(to_jsonb(new)) k
         where k <> 'updated_at' and to_jsonb(new)->k is distinct from to_jsonb(old)->k));
    end if;
  end if;
  insert into public.activity_logs(actor_id, actor_email, entity_type, entity_id, entity_ref, action, details)
  values (auth.uid(), auth.jwt()->>'email', TG_TABLE_NAME, (to_jsonb(r)->>'id')::uuid, to_jsonb(r)->>'ref_code', act, chg);
  return null;
end $$;
commit;
