-- LoveBooth beta: one-time migration AFTER supabase-spaces.sql.
-- Run on the SAME Supabase project, BEFORE deploying the beta frontend.
-- Existing uploads are backfilled from Supabase Storage metadata, and the
-- migration aborts without changes if any stored object cannot be accounted for.
begin;

-- Existing objects are retained. Abort if a size or space cannot be validated.
do $$
begin
  if exists (
    select 1 from storage.objects o
    where o.bucket_id='lovebooth-spaces'
      and (
        coalesce(o.metadata->>'size','') !~ '^[0-9]+$'
        or not exists (
          select 1 from public.spaces sp
          where sp.id::text=split_part(o.name,'/',1)
        )
      )
  ) then
    raise exception 'Media backfill requires review: invalid size or unknown space';
  end if;
  if exists (
    select 1 from public.memories m
    where not exists (
      select 1 from storage.objects o
      where o.bucket_id='lovebooth-spaces' and o.name=m.photo_path
    ) or (m.motion_path is not null and not exists (
      select 1 from storage.objects o
      where o.bucket_id='lovebooth-spaces' and o.name=m.motion_path
    ))
  ) then
    raise exception 'Media backfill requires review: memory references missing files';
  end if;
end $$;

alter table public.spaces
  add column quota_bytes bigint not null default 104857600 check (quota_bytes between 1048576 and 1073741824),
  add column quota_used_bytes bigint not null default 0 check (quota_used_bytes >= 0),
  add column quota_reserved_bytes bigint not null default 0 check (quota_reserved_bytes >= 0);
alter table public.memories
  add column stored_bytes bigint not null default 0 check (stored_bytes >= 0);

-- Account for existing photographs + videos linked to each memory.
UPDATE public.memories m
SET stored_bytes =
  COALESCE((SELECT (o.metadata->>'size')::bigint FROM storage.objects o
    WHERE o.bucket_id='lovebooth-spaces' AND o.name=m.photo_path),0)
  + COALESCE((SELECT (o.metadata->>'size')::bigint FROM storage.objects o
    WHERE o.bucket_id='lovebooth-spaces' AND o.name=m.motion_path),0);

-- Count every file in each space, including pre-existing orphaned files.
-- The unreferenced bytes remain reserved until safely cleaned up later.
UPDATE public.spaces sp
SET quota_used_bytes=COALESCE((
  SELECT sum((o.metadata->>'size')::bigint)
  FROM storage.objects o
  WHERE o.bucket_id='lovebooth-spaces'
    AND split_part(o.name,'/',1)=sp.id::text
),0);


create table public.media_reservations (
  upload_id uuid primary key,
  space_id uuid not null references public.spaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  bytes bigint not null check (bytes > 0 and bytes <= 6291456),
  created_at timestamptz not null default now()
);
create index media_reservations_space_idx on public.media_reservations (space_id);
alter table public.media_reservations enable row level security;
revoke all on public.media_reservations from public, anon, authenticated;

-- All new writes now go through the server-side quota service.
drop policy if exists "Members save memories in own space" on public.memories;
drop policy if exists "Upload owner can delete memory" on public.memories;
revoke insert, delete on public.memories from authenticated;
revoke insert(space_id,owner_id,kind,title,memory_date,photo_path,motion_path)
  on public.memories from authenticated;
drop policy if exists "Members only upload to own space and device folder" on storage.objects;
drop policy if exists "File uploader can remove files" on storage.objects;
-- Keep member SELECT policies for gallery downloads and read-only metadata.
-- Functions are service-role-only, and the trusted server needs explicit table rights.
grant usage on schema public to service_role;
grant select,update on public.spaces to service_role;
grant select,insert,delete on public.memories to service_role;
grant select,insert,delete on public.media_reservations to service_role;
grant select on public.space_members to service_role;

grant select(quota_bytes,quota_used_bytes,quota_reserved_bytes)
  on public.spaces to authenticated;

create or replace function public.lb_reserve_media(
  p_upload_id uuid, p_space_id uuid, p_owner_id uuid, p_bytes bigint
) returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_quota bigint; v_used bigint; v_reserved bigint;
begin
  if p_upload_id is null or p_space_id is null or p_owner_id is null
     or p_bytes is null or p_bytes <= 0 or p_bytes > 6291456 then
    raise exception 'Invalid upload reservation';
  end if;
  if not exists (select 1 from public.space_members where space_id=p_space_id and user_id=p_owner_id) then
    raise exception 'You are not a member of this space';
  end if;
  select quota_bytes,quota_used_bytes,quota_reserved_bytes
    into v_quota,v_used,v_reserved from public.spaces
    where id=p_space_id for update;
  if not found then raise exception 'Space not found'; end if;
  if v_used+v_reserved+p_bytes > v_quota then
    raise exception 'Space storage is full (100 MB beta quota)';
  end if;
  insert into public.media_reservations(upload_id,space_id,owner_id,bytes)
    values(p_upload_id,p_space_id,p_owner_id,p_bytes);
  update public.spaces set quota_reserved_bytes=quota_reserved_bytes+p_bytes where id=p_space_id;
end $$;

create or replace function public.lb_commit_media(
  p_upload_id uuid, p_owner_id uuid, p_kind text, p_title text,
  p_memory_date date, p_photo_path text, p_motion_path text
) returns uuid language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_res public.media_reservations%rowtype; v_memory uuid;
begin
  select * into v_res from public.media_reservations
    where upload_id=p_upload_id and owner_id=p_owner_id for update;
  if not found then raise exception 'Upload reservation expired or unavailable'; end if;
  if p_kind not in ('booth','memory') or char_length(btrim(p_title)) not between 1 and 85 then
    raise exception 'Invalid memory metadata';
  end if;
  if split_part(p_photo_path,'/',1)<>v_res.space_id::text
     or split_part(p_photo_path,'/',2)<>v_res.owner_id::text
     or split_part(p_photo_path,'/',3) not like v_res.upload_id::text||'.%'
     or (p_motion_path is not null and
       (split_part(p_motion_path,'/',1)<>v_res.space_id::text
        or split_part(p_motion_path,'/',2)<>v_res.owner_id::text
        or split_part(p_motion_path,'/',3) not like v_res.upload_id::text||'.%')) then
    raise exception 'Invalid media path';
  end if;
  insert into public.memories(space_id,owner_id,kind,title,memory_date,photo_path,motion_path,stored_bytes)
    values(v_res.space_id,v_res.owner_id,p_kind,p_title,p_memory_date,p_photo_path,p_motion_path,v_res.bytes)
    returning id into v_memory;
  update public.spaces
    set quota_reserved_bytes=quota_reserved_bytes-v_res.bytes,
        quota_used_bytes=quota_used_bytes+v_res.bytes
    where id=v_res.space_id;
  delete from public.media_reservations where upload_id=p_upload_id;
  return v_memory;
end $$;

create or replace function public.lb_release_media(
  p_upload_id uuid, p_owner_id uuid
) returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_res public.media_reservations%rowtype;
begin
  delete from public.media_reservations where upload_id=p_upload_id
    and owner_id=p_owner_id returning * into v_res;
  if found then
    update public.spaces
      set quota_reserved_bytes=quota_reserved_bytes-v_res.bytes
      where id=v_res.space_id;
  end if;
end $$;

create or replace function public.lb_delete_media(
  p_memory_id uuid, p_owner_id uuid
) returns void language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_space uuid; v_owner uuid; v_bytes bigint;
begin
  select space_id,owner_id,stored_bytes into v_space,v_owner,v_bytes
    from public.memories where id=p_memory_id for update;
  if not found then raise exception 'Memory not found'; end if;
  if v_owner<>p_owner_id then raise exception 'Only the uploader can delete this memory'; end if;
  delete from public.memories where id=p_memory_id;
  update public.spaces
    set quota_used_bytes=quota_used_bytes-v_bytes
    where id=v_space;
end $$;

revoke all on function public.lb_reserve_media(uuid,uuid,uuid,bigint) from public,anon,authenticated;
revoke all on function public.lb_commit_media(uuid,uuid,text,text,date,text,text) from public,anon,authenticated;
revoke all on function public.lb_release_media(uuid,uuid) from public,anon,authenticated;
revoke all on function public.lb_delete_media(uuid,uuid) from public,anon,authenticated;
grant execute on function public.lb_reserve_media(uuid,uuid,uuid,bigint) to service_role;
grant execute on function public.lb_commit_media(uuid,uuid,text,text,date,text,text) to service_role;
grant execute on function public.lb_release_media(uuid,uuid) to service_role;
grant execute on function public.lb_delete_media(uuid,uuid) to service_role;

commit;
