begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('property-walkthroughs','property-walkthroughs',false,52428800,array['video/mp4']);

create table public.property_walkthroughs (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id),
  uploaded_by uuid not null references auth.users(id),
  object_path text not null unique,
  duration_ms integer not null check(duration_ms between 1 and 120000),
  byte_size integer not null check(byte_size between 1 and 52428800),
  status text not null default 'pending' check(status in ('pending','approved','rejected','superseded')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  review_note text
);
create unique index one_approved_property_walkthrough on public.property_walkthroughs(property_id) where status='approved';
create unique index one_pending_property_walkthrough on public.property_walkthroughs(property_id) where status='pending';
alter table public.property_walkthroughs enable row level security;
revoke all on public.property_walkthroughs from public,anon,authenticated;

create function public.can_submit_walkthrough(property uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.properties p where p.id=property and p.deleted_at is null
    and p.status in ('draft','published') and
      (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid())));
$$;
revoke execute on function public.can_submit_walkthrough(uuid) from public,anon;
grant execute on function public.can_submit_walkthrough(uuid) to authenticated;

create policy owner_walkthrough_file_insert on storage.objects for insert to authenticated
  with check (bucket_id='property-walkthroughs' and public.customer_kind() in ('seller','admin')
    and name ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}[.]mp4$' and (storage.foldername(name))[1]=auth.uid()::text);
create policy owner_walkthrough_file_read on storage.objects for select to authenticated
  using (bucket_id='property-walkthroughs' and (public.is_admin()
    or (public.customer_kind()='seller' and (storage.foldername(name))[1]=auth.uid()::text)));

create function public.register_verified_walkthrough(
  property uuid, actor uuid, object_path text, duration_ms integer, byte_size integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare item uuid;
begin
  perform 1 from public.properties p where p.id=property and p.deleted_at is null
    and p.status in ('draft','published') and (
      p.seller_user_id=actor or exists(select 1 from public.user_roles r where r.user_id=actor and r.role in ('admin','staff'))
    ) for update;
  if not found or object_path !~ ('^'||actor||'/[a-f0-9-]{36}[.]mp4$')
    or not exists(select 1 from storage.objects o where o.bucket_id='property-walkthroughs' and o.name=object_path)
  then raise exception 'Walkthrough attachment is unavailable';end if;
  select id into item from public.property_walkthroughs
    where property_id=property and uploaded_by=actor and property_walkthroughs.object_path=register_verified_walkthrough.object_path;
  if found then return item;end if;
  update public.property_walkthroughs set status='superseded'
    where property_id=property and status='pending';
  insert into public.property_walkthroughs(property_id,uploaded_by,object_path,duration_ms,byte_size)
    values(property,actor,object_path,duration_ms,byte_size) returning id into item;
  return item;
end;
$$;
revoke execute on function public.register_verified_walkthrough(uuid,uuid,text,integer,integer)
  from public,anon,authenticated;
grant execute on function public.register_verified_walkthrough(uuid,uuid,text,integer,integer) to service_role;

create function public.review_property_walkthrough(
  walkthrough uuid, approved boolean, reason text
) returns void language plpgsql security definer set search_path='' as $$
declare item public.property_walkthroughs;
begin
  if not public.is_admin() then raise exception 'Administrator required';end if;
  if approved is null or coalesce(length(trim(reason)),0)>1000
    or (not approved and coalesce(length(trim(reason)),0)<5)
  then raise exception 'Record the reason for rejecting this video';end if;
  select * into strict item from public.property_walkthroughs where id=walkthrough;
  perform 1 from public.properties where id=item.property_id and deleted_at is null for update;
  if not found then raise exception 'Property is unavailable';end if;
  select * into strict item from public.property_walkthroughs where id=walkthrough and status='pending' for update;
  if approved then
    update public.property_walkthroughs set status='superseded'
      where property_id=item.property_id and status='approved';
  end if;
  update public.property_walkthroughs set status=case when approved then 'approved' else 'rejected' end,
    reviewed_by=auth.uid(),reviewed_at=now(),review_note=nullif(trim(reason),'')
    where id=walkthrough;
end;
$$;

create function public.property_walkthrough_review(property uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'status',w.status,
    'path',case when public.is_admin() or w.uploaded_by=auth.uid() then w.object_path end,
    'duration_ms',w.duration_ms,'note',w.review_note)
    order by w.created_at desc),'[]'::jsonb)
  from public.property_walkthroughs w
  join public.properties p on p.id=w.property_id
  where p.id=property and w.status in ('approved','pending','rejected') and p.deleted_at is null
    and (public.is_admin() or (public.customer_kind()='seller' and p.seller_user_id=auth.uid()));
$$;

create function public.published_walkthrough_path(property uuid) returns text
language sql stable security definer set search_path='' as $$
  select w.object_path from public.property_walkthroughs w join public.properties p on p.id=w.property_id
  where p.id=property and p.status='published' and p.deleted_at is null and w.status='approved';
$$;

revoke execute on function public.review_property_walkthrough(uuid,boolean,text),
  public.property_walkthrough_review(uuid),public.published_walkthrough_path(uuid) from public,anon,authenticated;
grant execute on function public.review_property_walkthrough(uuid,boolean,text),public.property_walkthrough_review(uuid) to authenticated;
grant execute on function public.published_walkthrough_path(uuid) to service_role;

create function public.unlinked_walkthrough_upload(object_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select (storage.foldername(object_path))[1]=auth.uid()::text
    and not exists(select 1 from public.property_walkthroughs w where w.object_path=$1);
$$;
revoke execute on function public.unlinked_walkthrough_upload(text) from public,anon;
grant execute on function public.unlinked_walkthrough_upload(text) to authenticated;
create policy cleanup_unlinked_walkthrough_upload on storage.objects for delete to authenticated
  using (bucket_id='property-walkthroughs' and public.customer_kind() in ('seller','admin')
    and public.unlinked_walkthrough_upload(name));

commit;
