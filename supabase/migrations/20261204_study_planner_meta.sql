-- Cronograma & Planejamento META integrado ao Cortex Studio
-- Migração 100% aditiva e idempotente

create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  title text not null,
  goal_summary text not null default '',
  start_date date not null,
  target_date date not null,
  daily_minutes integer not null default 90,
  status text not null default 'active' check (status in ('active', 'paused', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  day_number integer not null default 1,
  week_number integer not null default 1,
  scheduled_date date not null,
  unit_label text not null default '',
  title text not null,
  objective text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'review', 'done')),
  priority text not null default 'normal' check (priority in ('critical', 'high', 'normal', 'light')),
  estimated_minutes integer not null default 90,
  topic_id text,
  practice_mode text not null default 'topic' check (practice_mode in ('topic', 'mock_exam', 'error_review', 'official_pdf', 'light_review')),
  target_questions integer not null default 0,
  target_seconds_per_q integer not null default 100,
  explanation_md text not null default '',
  pdf_url text,
  videos_json jsonb not null default '[]'::jsonb,
  references_json jsonb not null default '[]'::jsonb,
  checklist_json jsonb not null default '[]'::jsonb,
  notes text not null default '',
  sort_order integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_study_plans_user_track
  on public.study_plans(user_id, track_id);

create index if not exists idx_study_plan_items_plan_date
  on public.study_plan_items(plan_id, scheduled_date, sort_order);

create index if not exists idx_study_plan_items_user_track_status
  on public.study_plan_items(user_id, track_id, status);

alter table public.study_plans enable row level security;
alter table public.study_plan_items enable row level security;

drop policy if exists "study_plans_select" on public.study_plans;
create policy "study_plans_select" on public.study_plans
  for select using (auth.uid() = user_id);

drop policy if exists "study_plans_insert" on public.study_plans;
create policy "study_plans_insert" on public.study_plans
  for insert with check (auth.uid() = user_id);

drop policy if exists "study_plans_update" on public.study_plans;
create policy "study_plans_update" on public.study_plans
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "study_plans_delete" on public.study_plans;
create policy "study_plans_delete" on public.study_plans
  for delete using (auth.uid() = user_id);

drop policy if exists "study_plan_items_select" on public.study_plan_items;
create policy "study_plan_items_select" on public.study_plan_items
  for select using (auth.uid() = user_id);

drop policy if exists "study_plan_items_insert" on public.study_plan_items;
create policy "study_plan_items_insert" on public.study_plan_items
  for insert with check (auth.uid() = user_id);

drop policy if exists "study_plan_items_update" on public.study_plan_items;
create policy "study_plan_items_update" on public.study_plan_items
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "study_plan_items_delete" on public.study_plan_items;
create policy "study_plan_items_delete" on public.study_plan_items
  for delete using (auth.uid() = user_id);
