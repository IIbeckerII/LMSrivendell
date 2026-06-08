-- ============================================================
-- Rivendell LMS – Seed Assignments
-- Run AFTER: schema + users are set up in Supabase
--
-- 1. Go to Supabase → Table Editor → users
-- 2. Copy the UUIDs for each user
-- 3. Run this script in the SQL Editor with real UUIDs
-- ============================================================

-- First, confirm your user and video IDs:
-- select id, name from public.users;
-- select id, title from public.videos order by created_at;

do $$
declare
  -- Paste real UUIDs here
  u_marcus  uuid := '<marcus-uuid>';
  u_dana    uuid := '<dana-uuid>';
  u_tyler   uuid := '<tyler-uuid>';
  u_admin   uuid := '<admin-uuid>';

  -- Video IDs (fetched by title to be safe)
  v_welcome   uuid;
  v_safety    uuid;
  v_hedge     uuid;
  v_client    uuid;
  v_mulch     uuid;
  v_fertilize uuid;
begin
  select id into v_welcome   from public.videos where title = 'Welcome to Rivendell Estate Care';
  select id into v_safety    from public.videos where title = 'Equipment Safety & Operation';
  select id into v_hedge     from public.videos where title = 'Hedge Trimming Best Practices';
  select id into v_client    from public.videos where title = 'Client Communication Standards';
  select id into v_mulch     from public.videos where title = 'Weekly Update – Mulch Season Prep';
  select id into v_fertilize from public.videos where title = 'Fertilizer Application Guide';

  -- Marcus Webb
  insert into public.assignments (user_id, video_id, due_date, progress, watched_seconds, completed, assigned_by)
  values
    (u_marcus, v_welcome,   current_date - 2,  100, 240, true,  u_admin),
    (u_marcus, v_safety,    current_date + 3,  65,  312, false, u_admin),
    (u_marcus, v_hedge,     current_date + 7,  0,   0,   false, u_admin)
  on conflict (user_id, video_id) do nothing;

  -- Dana Reyes
  insert into public.assignments (user_id, video_id, due_date, progress, watched_seconds, completed, assigned_by)
  values
    (u_dana, v_welcome, current_date - 1,  100, 240, true,  u_admin),
    (u_dana, v_client,  current_date + 5,  30,  90,  false, u_admin),
    (u_dana, v_mulch,   current_date + 2,  0,   0,   false, u_admin)
  on conflict (user_id, video_id) do nothing;

  -- Tyler Brooks
  insert into public.assignments (user_id, video_id, due_date, progress, watched_seconds, completed, assigned_by)
  values
    (u_tyler, v_welcome,   current_date + 1,  45, 108, false, u_admin),
    (u_tyler, v_fertilize, current_date + 10, 0,  0,   false, u_admin)
  on conflict (user_id, video_id) do nothing;
end $$;

-- Verify:
-- select u.name, v.title, a.progress, a.completed, a.due_date
-- from assignments a
-- join users u on u.id = a.user_id
-- join videos v on v.id = a.video_id
-- order by u.name, a.due_date;
