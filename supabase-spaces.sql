-- LoveBooth Spaces v3 — run ONCE in a NEW Supabase project SQL Editor.
-- This is not an in-place migration from the original single-couple v2 schema.
-- Enable Authentication -> Providers -> Anonymous Sign-Ins before using this app.

create table public.spaces (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  name text not null check (length(btrim(name)) between 1 and 64),
  kind text not null check (kind in ('couple','group')),
  max_members smallint not null check (max_members between 2 and 12),
  password_salt text not null,
  password_hash text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.space_members (
  space_id uuid not null references public.spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
create index space_members_user_idx on public.space_members (user_id);

create table public.space_settings (
  space_id uuid primary key references public.spaces(id) on delete cascade,
  her_name text not null default 'cutie' check (length(her_name)<=45),
  your_name text not null default 'your favorite person' check (length(your_name)<=45),
  letters jsonb not null default '[]'::jsonb check (jsonb_typeof(letters)='array' and pg_column_size(letters) <= 32000),
  quiz_questions jsonb not null default '[]'::jsonb check (jsonb_typeof(quiz_questions)='array' and pg_column_size(quiz_questions) <= 32000),
  booth_preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(booth_preferences)='object' and pg_column_size(booth_preferences) <= 5000),
  updated_at timestamptz not null default now()
);

create table public.memories (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  owner_id uuid not null references auth.users(id),
  kind text not null check(kind in ('booth','memory')),
  title text not null check(char_length(btrim(title)) between 1 and 85),
  memory_date date,
  photo_path text not null check (length(photo_path) between 45 and 280),
  motion_path text check (motion_path is null or length(motion_path) between 45 and 280),
  created_at timestamptz not null default now(),
  photo_day date not null default ((now() at time zone 'Asia/Manila')::date)
);
create index memories_space_created_idx on public.memories (space_id,created_at desc);
create index memories_space_streak_idx on public.memories (space_id,kind,photo_day);

-- Rate limit consecutive wrong space-password attempts per Supabase Auth identity.
-- Protected: only Edge Function's service-role client can access this table.
create table public.space_login_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  occurred_at timestamptz not null default now()
);
create index space_login_attempts_idx on public.space_login_attempts(user_id,occurred_at desc);

alter table public.spaces enable row level security;
alter table public.space_members enable row level security;
alter table public.space_settings enable row level security;
alter table public.memories enable row level security;
alter table public.space_login_attempts enable row level security;

revoke all on public.spaces,public.space_members,public.space_settings,public.memories,public.space_login_attempts from public,anon,authenticated;
grant usage on schema public to authenticated;
grant select(id,code,name,kind,max_members,created_at) on public.spaces to authenticated;
grant select(space_id,user_id,joined_at) on public.space_members to authenticated;
grant select on public.space_settings to authenticated;
grant update(her_name,your_name,letters,quiz_questions,booth_preferences,updated_at) on public.space_settings to authenticated;
grant select,delete on public.memories to authenticated;
grant insert(space_id,owner_id,kind,title,memory_date,photo_path,motion_path) on public.memories to authenticated;

create policy "Member can read own memberships" on public.space_members
for select to authenticated using(user_id=(select auth.uid()));
create policy "Members can view their spaces" on public.spaces
for select to authenticated using(exists(
  select 1 from public.space_members m
  where m.space_id=id and m.user_id=(select auth.uid())
));
create policy "Members can read space settings" on public.space_settings
for select to authenticated using(exists(
  select 1 from public.space_members m
  where m.space_id=space_settings.space_id and m.user_id=(select auth.uid())
));
create policy "Members can update space settings" on public.space_settings
for update to authenticated using(exists(
  select 1 from public.space_members m
  where m.space_id=space_settings.space_id and m.user_id=(select auth.uid())
)) with check(exists(
  select 1 from public.space_members m
  where m.space_id=space_settings.space_id and m.user_id=(select auth.uid())
));
create policy "Members can see shared memories in own space" on public.memories
for select to authenticated using(exists(
  select 1 from public.space_members m
  where m.space_id=memories.space_id and m.user_id=(select auth.uid())
));
create policy "Members save memories in own space" on public.memories
for insert to authenticated with check(
  owner_id=(select auth.uid())
  and exists(select 1 from public.space_members m where m.space_id=memories.space_id and m.user_id=(select auth.uid()))
  and split_part(photo_path,'/',1)=space_id::text
  and split_part(photo_path,'/',2)=(select auth.uid())::text
  and (motion_path is null or (split_part(motion_path,'/',1)=space_id::text and split_part(motion_path,'/',2)=(select auth.uid())::text))
);
create policy "Upload owner can delete memory" on public.memories
for delete to authenticated using(owner_id=(select auth.uid())
 and exists(select 1 from public.space_members m where m.space_id=memories.space_id and m.user_id=(select auth.uid())));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('lovebooth-spaces','lovebooth-spaces',false,14680064,
        array['image/jpeg','image/png','image/webp','video/webm','video/mp4']);

create policy "Space members can download files" on storage.objects
for select to authenticated using(
  bucket_id='lovebooth-spaces'
  and exists(select 1 from public.space_members m where m.space_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()))
);
create policy "Members only upload to own space and device folder" on storage.objects
for insert to authenticated with check(
  bucket_id='lovebooth-spaces'
  and (storage.foldername(name))[2]=(select auth.uid())::text
  and exists(select 1 from public.space_members m where m.space_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()))
);
create policy "File uploader can remove files" on storage.objects
for delete to authenticated using(
  bucket_id='lovebooth-spaces'
  and (storage.foldername(name))[2]=(select auth.uid())::text
  and exists(select 1 from public.space_members m where m.space_id::text=(storage.foldername(name))[1] and m.user_id=(select auth.uid()))
);

-- Optional realtime. App also refreshes every minute.
alter publication supabase_realtime add table public.memories;

-- NEVER put service-role keys or group passwords in the browser, repo or SQL samples.
-- The Edge Function must be deployed to create/join spaces with server-side password checks.
