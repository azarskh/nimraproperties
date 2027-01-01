begin;

create table public.concierge_listing_reviews (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id),
  owner_contact_id uuid not null references public.seller_contacts(id),
  version integer not null,
  snapshot jsonb not null,
  token_hash bytea not null unique,
  status text not null default 'awaiting_owner' check(status in ('awaiting_owner','approved','changes_requested')),
  verification_reference text not null check(length(trim(verification_reference)) between 10 and 500),
  corrections text,
  expires_at timestamptz not null default(now()+interval '14 days'),
  revoked_at timestamptz,
  responded_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(property_id,version)
);
alter table public.concierge_listing_reviews enable row level security;
revoke all on public.concierge_listing_reviews from public,anon,authenticated;
grant select(id,property_id,owner_contact_id,version,status,expires_at,revoked_at,responded_at,created_at)
  on public.concierge_listing_reviews to service_role;

create function public.concierge_listing_snapshot(p public.properties) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object('reference',p.ref_code,'title',p.title,'description',p.description,
    'locality',p.locality,'category',p.category,'purpose',p.purpose,'property_type',p.property_type,
    'bhk',p.bhk,'price',p.price,'carpet_area',p.carpet_area,'builtup_area',p.builtup_area,
    'furnishing',p.furnishing,'parking',p.parking,'maintenance',p.maintenance,'deposit',p.deposit,
    'amenities',p.amenities,'possession_status',p.possession_status)
$$;

-- Track the reviewed media and private listing data without returning either
-- the private record or its digest to a holder of the review link.
alter table public.concierge_listing_reviews add column content_hash bytea not null;
create function public.concierge_listing_hash(p public.properties) returns bytea
language sql stable set search_path='' as $$
  select sha256(convert_to((to_jsonb(p) - array['updated_at','status','published_at','featured','interest_count'])::text,'UTF8'))
$$;

create function public.prepare_concierge_listing_review(property uuid, verification text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.properties; number integer; review uuid;
  token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if not public.is_admin() or coalesce(length(trim(verification)),0) not between 10 and 500
  then raise exception 'Verify the Owner and their authority before preparing the review';end if;
  select * into strict p from public.properties where id=property and status='draft' and deleted_at is null
    and seller_contact_id is not null for update;
  update public.concierge_listing_reviews set revoked_at=now() where property_id=property and revoked_at is null;
  select coalesce(max(l.version),0)+1 into number from public.concierge_listing_reviews l where l.property_id=property;
  insert into public.concierge_listing_reviews(property_id,owner_contact_id,version,snapshot,content_hash,
    token_hash,verification_reference,created_by)
    values(property,p.seller_contact_id,number,public.concierge_listing_snapshot(p),public.concierge_listing_hash(p),
      public.concierge_token_hash(token),trim(verification),auth.uid()) returning id into review;
  return jsonb_build_object('id',review,'token',token,'version',number);
end;
$$;

create function public.open_concierge_listing_review(review uuid, token text default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'version',l.version,'status',l.status,'listing',l.snapshot)
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.id=review and l.revoked_at is null and l.expires_at>now()
    and p.status='draft' and p.deleted_at is null and l.content_hash=public.concierge_listing_hash(p)
    and public.customer_kind()<>'locked'
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid())
      or l.token_hash=public.concierge_token_hash(token))
$$;

create function public.respond_concierge_listing_review(review uuid, token text, response text, corrections text default null)
returns void language plpgsql security definer set search_path='' as $$
declare record public.concierge_listing_reviews; original public.properties;
begin
  if response is null or response not in ('approved','changes_requested')
    or length(coalesce(corrections,''))>2000
    or (response='changes_requested' and length(trim(coalesce(corrections,'')))<5)
  then raise exception 'Confirm permission to publish or describe the required changes';end if;
  select p.* into strict original from public.properties p join public.concierge_listing_reviews l on l.property_id=p.id
    where l.id=review for update of p;
  select * into strict record from public.concierge_listing_reviews l where l.id=review for update;
  if record.revoked_at is not null or record.expires_at<=now() or original.status<>'draft'
    or original.deleted_at is not null or record.content_hash<>public.concierge_listing_hash(original)
    or public.customer_kind() in ('locked','admin')
    or not coalesce(record.token_hash=public.concierge_token_hash(token)
      or (public.customer_kind()='seller' and original.seller_user_id=auth.uid()),false)
  then raise exception 'Open the latest private review link';end if;
  if record.status=response then return;end if;
  if record.status<>'awaiting_owner' then raise exception 'This review was already answered';end if;
  update public.concierge_listing_reviews set status=response,corrections=nullif(trim(respond_concierge_listing_review.corrections),''),
    responded_at=now() where id=review;
end;
$$;

create function public.require_concierge_listing_permission() returns trigger
language plpgsql security definer set search_path='' as $$
declare review public.concierge_listing_reviews;
begin
  if old.status<>'draft' or new.status<>'published' then return new;end if;
  select * into review from public.concierge_listing_reviews where property_id=new.id order by version desc limit 1;
  if not found then return new;end if;
  if review.status<>'approved' or review.revoked_at is not null
    or review.content_hash<>public.concierge_listing_hash(new) or new.price<=0
  then raise exception 'Obtain approval for the current draft and set an asking price before publishing';end if;
  return new;
end;
$$;
create trigger concierge_listing_publish_guard before update of status on public.properties
  for each row execute function public.require_concierge_listing_permission();

create function public.admin_concierge_listing_status(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',l.id,'status',l.status,'version',l.version,
    'corrections',l.corrections,'responded_at',l.responded_at,
    'stale',l.content_hash<>public.concierge_listing_hash(p))
  from public.concierge_listing_reviews l join public.properties p on p.id=l.property_id
  where l.property_id=property and public.is_admin() order by l.version desc limit 1
$$;

revoke execute on function public.concierge_listing_snapshot(public.properties),
  public.concierge_listing_hash(public.properties),public.require_concierge_listing_permission() from public,anon,authenticated;
revoke execute on function public.prepare_concierge_listing_review(uuid,text),
  public.admin_concierge_listing_status(uuid) from public,anon;
grant execute on function public.prepare_concierge_listing_review(uuid,text),
  public.admin_concierge_listing_status(uuid) to authenticated;
revoke execute on function public.open_concierge_listing_review(uuid,text),
  public.respond_concierge_listing_review(uuid,text,text,text) from public;
grant execute on function public.open_concierge_listing_review(uuid,text),
  public.respond_concierge_listing_review(uuid,text,text,text) to anon,authenticated;
commit;
