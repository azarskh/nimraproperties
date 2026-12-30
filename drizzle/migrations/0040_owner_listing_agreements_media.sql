begin;

alter table public.visit_operations_settings add column owner_terms_version text,add column owner_terms text,
  add constraint owner_terms_configured_together check (
    (owner_terms_version is null and owner_terms is null)
    or (coalesce(length(trim(owner_terms_version)),0) between 1 and 100
      and coalesce(length(trim(owner_terms)),0) between 1 and 20000)
  );

create table public.owner_listing_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.seller_profiles(user_id),
  terms_version text not null,
  terms_text text not null,
  accepted_at timestamptz not null default now(),
  unique(owner_id,terms_version)
);
alter table public.owner_listing_acknowledgements enable row level security;
revoke all on public.owner_listing_acknowledgements from public,anon,authenticated;
alter table public.seller_applications
  add column owner_acknowledgement_id uuid references public.owner_listing_acknowledgements(id);

create function public.owner_listing_terms() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('version',owner_terms_version,'text',owner_terms)
  from public.visit_operations_settings where id=1 and owner_terms_version is not null;
$$;

create function public.manage_owner_listing_terms(version text, agreement text) returns void
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for update;
  if cfg.owner_terms_version is not null and cfg.owner_terms_version=trim(version)
    and cfg.owner_terms is distinct from trim(agreement)
  then raise exception 'Change the agreement version when the wording changes';end if;
  if exists(select 1 from public.owner_listing_acknowledgements
    where terms_version=trim(version) and terms_text is distinct from trim(agreement))
  then raise exception 'The agreement version has already been accepted with different wording';end if;
  update public.visit_operations_settings set owner_terms_version=nullif(trim(version),''),
    owner_terms=nullif(trim(agreement),'') where id=1;
end;
$$;

create function public.accept_owner_listing_terms(version text) returns void
language plpgsql security definer set search_path='' as $$
declare cfg public.visit_operations_settings;
begin
  if public.customer_kind() is distinct from 'seller' then raise exception 'Owner account required';end if;
  select * into strict cfg from public.visit_operations_settings where id=1 for share;
  if version is null or version is distinct from cfg.owner_terms_version
  then raise exception 'Review the current Owner agreement';end if;
  insert into public.owner_listing_acknowledgements(owner_id,terms_version,terms_text)
    values(auth.uid(),cfg.owner_terms_version,cfg.owner_terms) on conflict (owner_id,terms_version) do nothing;
end;
$$;
revoke execute on function public.owner_listing_terms(),public.manage_owner_listing_terms(text,text),
  public.accept_owner_listing_terms(text) from public,anon,authenticated;
grant execute on function public.owner_listing_terms() to anon,authenticated;
grant execute on function public.manage_owner_listing_terms(text,text),public.accept_owner_listing_terms(text) to authenticated;

create function public.require_owner_listing_agreement() returns trigger
language plpgsql security definer set search_path='' as $$
declare current_version text;
begin
  if new.owner_user_id=auth.uid() and public.customer_kind() not in ('admin','seller') then
    raise exception 'Owner account required';
  end if;
  if new.owner_user_id=auth.uid() and public.customer_kind()='seller' then
    select owner_terms_version into current_version from public.visit_operations_settings where id=1 for share;
    if current_version is not null then
      select a.id into new.owner_acknowledgement_id from public.owner_listing_acknowledgements a
        where a.owner_id=auth.uid() and a.terms_version=current_version;
      if new.owner_acknowledgement_id is null then raise exception 'Accept the current Owner agreement before submission';end if;
    else
      new.owner_acknowledgement_id:=null;
    end if;

    if coalesce(cardinality(new.photo_paths),0)=0 and new.details->>'media_plan' is distinct from 'nimra_photoshoot'
    then raise exception 'Upload photographs or request a Nimra photoshoot';end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.require_owner_listing_agreement() from public,anon,authenticated;
create trigger require_owner_listing_agreement before insert on public.seller_applications
for each row execute function public.require_owner_listing_agreement();

create function public.create_listing_photoshoot_request() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.details->>'media_plan'='nimra_photoshoot' and new.owner_user_id=auth.uid()
    and public.customer_kind()='seller' then
    insert into public.photo_shoots(application_id,contact_name,contact_phone,charge,notes)
      values(new.id,new.owner_name,new.owner_phone,999,'Professional photoshoot requested with listing submission');
  end if;
  return new;
end;
$$;
revoke execute on function public.create_listing_photoshoot_request() from public,anon,authenticated;
create trigger create_listing_photoshoot_request after insert on public.seller_applications
for each row execute function public.create_listing_photoshoot_request();

create function public.require_listing_photos_for_publication() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status='published' and (tg_op='INSERT' or old.status is distinct from new.status
    or new.photos is distinct from old.photos) and coalesce(cardinality(new.photos),0)=0
    and exists(select 1 from public.seller_applications a
      where (a.property_id=new.id or a.id=new.application_id) and a.details->>'media_plan'='nimra_photoshoot')
  then raise exception 'Approve property photographs before publication';end if;
  return new;
end;
$$;
revoke execute on function public.require_listing_photos_for_publication() from public,anon,authenticated;
create trigger require_listing_photos_for_publication before insert or update of status,photos on public.properties
for each row execute function public.require_listing_photos_for_publication();

commit;
