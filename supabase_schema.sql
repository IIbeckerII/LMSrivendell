-- ============================================================
-- Rivendell LMS – Supabase Schema + Seed
-- Run this in the Supabase SQL Editor
-- ============================================================

-- 1. users (extends auth.users)
create table if not exists public.users (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  role text not null default 'employee' check (role in ('employee','admin')),
  avatar text,
  created_at timestamptz default now()
);
alter table public.users enable row level security;

-- 2. videos
create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  topic text not null check (topic in ('Onboarding','Best Practices','Weekly Knowledge','Safety')),
  youtube_id text not null,
  duration_seconds integer not null,
  description text,
  created_at timestamptz default now()
);
alter table public.videos enable row level security;

-- 3. assignments
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete cascade,
  due_date date not null,
  progress integer default 0,
  watched_seconds integer default 0,
  completed boolean default false,
  assigned_by uuid references public.users(id),
  assigned_at timestamptz default now(),
  unique (user_id, video_id)
);
alter table public.assignments enable row level security;

-- ============================================================
-- Helper function
-- ============================================================
create or replace function public.is_admin()
returns boolean language sql security definer as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role = 'admin'
  );
$$;

-- ============================================================
-- RLS Policies – users
-- ============================================================
drop policy if exists "users: read own row" on public.users;
create policy "users: read own row" on public.users
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists "users: insert own row" on public.users;
create policy "users: insert own row" on public.users
  for insert with check (id = auth.uid());

drop policy if exists "users: update own row" on public.users;
create policy "users: update own row" on public.users
  for update using (id = auth.uid() or public.is_admin());

-- ============================================================
-- RLS Policies – videos
-- ============================================================
drop policy if exists "videos: all authenticated can read" on public.videos;
create policy "videos: all authenticated can read" on public.videos
  for select using (auth.role() = 'authenticated');

drop policy if exists "videos: only admins can write" on public.videos;
create policy "videos: only admins can write" on public.videos
  for all using (public.is_admin());

-- ============================================================
-- RLS Policies – assignments
-- ============================================================
drop policy if exists "assignments: employees see own" on public.assignments;
create policy "assignments: employees see own" on public.assignments
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "assignments: employees update own" on public.assignments;
create policy "assignments: employees update own" on public.assignments
  for update using (user_id = auth.uid() or public.is_admin());

drop policy if exists "assignments: admins insert" on public.assignments;
create policy "assignments: admins insert" on public.assignments
  for insert with check (public.is_admin() or user_id = auth.uid());

drop policy if exists "assignments: admins delete" on public.assignments;
create policy "assignments: admins delete" on public.assignments
  for delete using (public.is_admin());

-- ============================================================
-- Seed: Videos (safe to re-run – uses ON CONFLICT DO NOTHING)
-- ============================================================
insert into public.videos (title, topic, youtube_id, duration_seconds, description) values
  ('Welcome to Rivendell Estate Care', 'Onboarding', 'dQw4w9WgXcQ', 240, 'Overview of our company values and standards.'),
  ('Equipment Safety & Operation', 'Safety', 'dQw4w9WgXcQ', 480, 'Proper use of mowers, trimmers, and blowers.'),
  ('Hedge Trimming Best Practices', 'Best Practices', 'dQw4w9WgXcQ', 360, 'Techniques for clean, professional hedge cuts.'),
  ('Client Communication Standards', 'Onboarding', 'dQw4w9WgXcQ', 300, 'How to represent Rivendell professionally.'),
  ('Weekly Update – Mulch Season Prep', 'Weekly Knowledge', 'dQw4w9WgXcQ', 180, 'Tips for the upcoming spring mulch season.'),
  ('Fertilizer Application Guide', 'Best Practices', 'dQw4w9WgXcQ', 420, 'Correct rates and timing for fertilizer.')
on conflict do nothing;

-- ============================================================
-- NOTE: Create auth users via Supabase Dashboard or Auth API,
-- then run the insert below substituting real UUIDs.
--
-- After creating each user in Supabase Auth, insert their
-- profile row like this:
--
-- insert into public.users (id, name, role, avatar) values
--   ('<admin-uuid>',   'Jeremiah',    'admin',    'JR'),
--   ('<marcus-uuid>',  'Marcus Webb', 'employee', 'MW'),
--   ('<dana-uuid>',    'Dana Reyes',  'employee', 'DR'),
--   ('<tyler-uuid>',   'Tyler Brooks','employee', 'TB');
-- ============================================================
