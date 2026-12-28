-- LoveBooth "together" features: time capsules, reactions, comments, daily question,
-- reminders, and the long-distance booth. Run ONCE, after supabase-spaces.sql and
-- supabase-beta-storage-migration.sql. Adds lb_* tables only; no existing data is changed.
begin;

-- Lets reactions and comments prove that a photo belongs to the space they name.
alter table public.memories add constraint memories_id_space_key unique (id, space_id);

---------------------------------------------------------------- time capsules
create table public.lb_capsules (
  id uuid primary key default gen_random_uuid(),
  space_id uuid not null references public.spaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 40),
  title text not null check (char_length(btrim(title)) between 1 and 60),
  color text not null default 'pink' check (color in ('blue','pink','cream','yellow','purple','rose')),
  opens_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index lb_capsules_space_idx on public.lb_capsules (space_id, opens_at);
create index lb_capsules_author_idx on public.lb_capsules (author_id);
-- The words live apart from the envelope, so the envelope can be shown while the words stay locked.
create table public.lb_capsule_bodies (
  capsule_id uuid primary key references public.lb_capsules(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 4000)
);

---------------------------------------------------------------- reactions and comments
create table public.lb_reactions (
  memory_id uuid not null,
  space_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('heart','smile','flame','flower')),
  created_at timestamptz not null default now(),
  primary key (memory_id, user_id, kind),
  foreign key (memory_id, space_id) references public.memories(id, space_id) on delete cascade
);
create index lb_reactions_space_idx on public.lb_reactions (space_id);
create index lb_reactions_user_idx on public.lb_reactions (user_id);
create table public.lb_comments (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null,
  space_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 40),
  body text not null check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now(),
  foreign key (memory_id, space_id) references public.memories(id, space_id) on delete cascade
);
create index lb_comments_space_idx on public.lb_comments (space_id, created_at desc);
create index lb_comments_memory_idx on public.lb_comments (memory_id, space_id);
create index lb_comments_user_idx on public.lb_comments (user_id);

---------------------------------------------------------------- question of the day
create table public.lb_answers (
  space_id uuid not null references public.spaces(id) on delete cascade,
  day date not null,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  author_name text not null check (char_length(btrim(author_name)) between 1 and 40),
  question text not null check (char_length(question) between 1 and 200),
  body text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  primary key (space_id, day, user_id)
);
create index lb_answers_user_idx on public.lb_answers (user_id);

---------------------------------------------------------------- reminders
create table public.lb_push_subs (
  -- Only real browser push services, so the reminder job can never be aimed at another server.
  endpoint text primary key check (length(endpoint) <= 1000 and endpoint ~
    '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.push\.apple\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com)/'),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  space_id uuid not null references public.spaces(id) on delete cascade,
  tz text not null check ((timestamptz '2026-01-01 00:00+00' at time zone tz) is not null),
  hour smallint not null check (hour between 0 and 23),
  last_sent date,
  created_at timestamptz not null default now()
);
create index lb_push_subs_user_idx on public.lb_push_subs (user_id);
create index lb_push_subs_space_idx on public.lb_push_subs (space_id);
-- Signing key and job password. Filled in by the "remind" Edge Function; browsers cannot read it.
create table public.lb_push_config (
  id boolean primary key default true check (id),
  public_key text,
  private_jwk jsonb,
  cron_secret text not null default (replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''))
);
insert into public.lb_push_config default values;

---------------------------------------------------------------- who may do what
alter table public.lb_capsules enable row level security;
alter table public.lb_capsule_bodies enable row level security;
alter table public.lb_reactions enable row level security;
alter table public.lb_comments enable row level security;
alter table public.lb_answers enable row level security;
alter table public.lb_push_subs enable row level security;
alter table public.lb_push_config enable row level security;
revoke all on public.lb_capsules, public.lb_capsule_bodies, public.lb_reactions, public.lb_comments,
  public.lb_answers, public.lb_push_subs, public.lb_push_config from public, anon, authenticated;

grant select, delete on public.lb_capsules to authenticated;
grant select on public.lb_capsule_bodies to authenticated;
grant select, delete, insert (memory_id, space_id, kind) on public.lb_reactions to authenticated;
grant select, delete, insert (memory_id, space_id, author_name, body) on public.lb_comments to authenticated;
grant select, insert (space_id, day, author_name, question, body) on public.lb_answers to authenticated;
grant select (endpoint, user_id, space_id, tz, hour), delete, insert (endpoint, space_id, tz, hour) on public.lb_push_subs to authenticated;
grant select, update on public.lb_push_config to service_role;
grant select, delete on public.lb_push_subs to service_role;

-- Has the signed-in person answered this day? Needed so the answers rule can look at its own table.
create function public.lb_has_answered(p_space uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lb_answers
    where space_id = p_space and day = p_day and user_id = (select auth.uid()));
$$;
-- How many other people answered, without revealing what they said.
create function public.lb_others_answered(p_space uuid, p_day date) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.lb_answers
  where space_id = p_space and day = p_day and user_id <> (select auth.uid())
    and exists (select 1 from public.space_members m
      where m.space_id = p_space and m.user_id = (select auth.uid()));
$$;
-- Envelope and words are saved together or not at all.
create function public.lb_add_capsule(p_space uuid, p_author text, p_title text, p_body text, p_color text, p_opens timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.space_members where space_id = p_space and user_id = (select auth.uid())) then
    raise exception 'You are not a member of this space';
  end if;
  if p_opens is null or p_opens <= now() or p_opens > now() + interval '20 years' then
    raise exception 'Pick a future date within the next 20 years';
  end if;
  if (select count(*) from public.lb_capsules where space_id = p_space) >= 200 then
    raise exception 'This space already has 200 time capsules';
  end if;
  insert into public.lb_capsules (space_id, author_id, author_name, title, color, opens_at)
    values (p_space, (select auth.uid()), btrim(p_author), btrim(p_title), p_color, p_opens) returning id into v_id;
  insert into public.lb_capsule_bodies (capsule_id, body) values (v_id, p_body);
  return v_id;
end $$;
-- Phones whose reminder hour is now, in spaces with no strip yet today. Marks them as sent.
create function public.lb_due_reminders() returns table (endpoint text)
language sql security definer set search_path = '' as $$
  update public.lb_push_subs s set last_sent = (now() at time zone s.tz)::date
  where extract(hour from now() at time zone s.tz) = s.hour
    and s.last_sent is distinct from (now() at time zone s.tz)::date
    and exists (select 1 from public.space_members m where m.space_id = s.space_id and m.user_id = s.user_id)
    and not exists (select 1 from public.memories r where r.space_id = s.space_id and r.kind = 'booth'
      and r.photo_day = (now() at time zone 'Asia/Manila')::date)
  returning s.endpoint;
$$;
revoke all on function public.lb_has_answered(uuid, date), public.lb_others_answered(uuid, date),
  public.lb_add_capsule(uuid, text, text, text, text, timestamptz), public.lb_due_reminders() from public, anon, authenticated;
grant execute on function public.lb_has_answered(uuid, date), public.lb_others_answered(uuid, date),
  public.lb_add_capsule(uuid, text, text, text, text, timestamptz) to authenticated;
grant execute on function public.lb_due_reminders() to service_role;

-- space_members only shows people their own memberships, so these checks mean "am I in this space?"
create policy "Members see envelopes" on public.lb_capsules for select to authenticated
  using (space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "Writers remove their capsules" on public.lb_capsules for delete to authenticated
  using (author_id = (select auth.uid()) and space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "Words unlock on their date" on public.lb_capsule_bodies for select to authenticated
  using (exists (select 1 from public.lb_capsules c where c.id = capsule_id
    and (c.opens_at <= now() or c.author_id = (select auth.uid()))));

create policy "Members see reactions" on public.lb_reactions for select to authenticated
  using (space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "Members react" on public.lb_reactions for insert to authenticated
  with check (user_id = (select auth.uid()) and space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "People remove their reactions" on public.lb_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Members see comments" on public.lb_comments for select to authenticated
  using (space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "Members comment" on public.lb_comments for insert to authenticated
  with check (user_id = (select auth.uid()) and space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "People remove their comments" on public.lb_comments for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "Answers unlock once you answer, or the day after" on public.lb_answers for select to authenticated
  using (space_id in (select space_id from public.space_members where user_id = (select auth.uid()))
    and (user_id = (select auth.uid()) or day < (now() at time zone 'Asia/Manila')::date or public.lb_has_answered(space_id, day)));
create policy "Members answer today" on public.lb_answers for insert to authenticated
  with check (user_id = (select auth.uid()) and day = (now() at time zone 'Asia/Manila')::date
    and space_id in (select space_id from public.space_members where user_id = (select auth.uid())));

create policy "People see their reminders" on public.lb_push_subs for select to authenticated
  using (user_id = (select auth.uid()));
create policy "People turn reminders on" on public.lb_push_subs for insert to authenticated
  with check (user_id = (select auth.uid()) and space_id in (select space_id from public.space_members where user_id = (select auth.uid())));
create policy "People turn reminders off" on public.lb_push_subs for delete to authenticated
  using (user_id = (select auth.uid()));

---------------------------------------------------------------- live updates
alter publication supabase_realtime add table public.lb_capsules, public.lb_reactions, public.lb_comments, public.lb_answers;
-- The long-distance booth talks over a private channel named lb-far:<space id>.
create policy "LoveBooth members listen in their booth" on realtime.messages for select to authenticated
  using (realtime.messages.extension in ('broadcast','presence') and exists (select 1 from public.space_members m
    where m.user_id = (select auth.uid()) and 'lb-far:' || m.space_id::text = (select realtime.topic())));
create policy "LoveBooth members talk in their booth" on realtime.messages for insert to authenticated
  with check (realtime.messages.extension in ('broadcast','presence') and exists (select 1 from public.space_members m
    where m.user_id = (select auth.uid()) and 'lb-far:' || m.space_id::text = (select realtime.topic())));

commit;
