-- Cortex Studio: Multi-Trilhas, Segundo Cérebro (Obsidian Sync) e Observabilidade LangGraph
-- Migração 100% aditiva e idempotente (preserva todas as tabelas e dados existentes do IREB CPRE-FL e RPG).

-- 1. Trilhas de Estudo (Mundos)
create table if not exists public.study_tracks (
  id text primary key,
  user_id uuid references auth.users(id) on delete cascade,
  slug text not null,
  title text not null,
  category text not null check (category in ('certificacao', 'concurso', 'tecnologia', 'idioma', 'academico', 'outro')),
  description text not null default '',
  accent_color text not null default '#4f46e5',
  icon text not null default 'GraduationCap',
  vault_folder text not null,
  tutor_persona text not null default '',
  exam_rules text not null default '',
  is_builtin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.study_tracks (
  id, user_id, slug, title, category, description, accent_color, icon, vault_folder, tutor_persona, exam_rules, is_builtin
) values (
  'ireb-cpre-fl',
  null,
  'ireb-cpre-fl',
  'IREB CPRE-FL',
  'certificacao',
  'Certificação internacional IREB Certified Professional for Requirements Engineering — Foundation Level (Syllabus v3.2).',
  '#4f46e5',
  'GraduationCap',
  '10-Trilhas/ireb-cpre-fl',
  'Professor especialista em Engenharia de Requisitos (IREB CPRE-FL), didático, socrático e fiel à terminologia oficial do Syllabus.',
  'Certificação internacional IREB CPRE Foundation Level (Syllabus v3.2). Questões objetivas de resposta única e múltipla escolha com rigor terminológico.',
  true
) on conflict (id) do nothing;

-- 2. Tópicos por Trilha
create table if not exists public.track_topics (
  id text primary key,
  track_id text not null references public.study_tracks(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  slug text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_track_topics_track on public.track_topics(track_id);

-- 3. Questões Customizadas / Geradas / Importadas por Trilha
create table if not exists public.track_questions (
  codigo text primary key,
  track_id text not null references public.study_tracks(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  numero integer not null,
  enunciado text not null,
  tipo text not null check (tipo in ('unica', 'multipla')),
  quantidade_respostas text not null default '1 resposta',
  alternativas jsonb not null,
  resposta_correta jsonb not null,
  explicacao text not null default '',
  topic_id text,
  source_origin text not null default 'manual' check (source_origin in ('manual', 'import_json', 'ai_generated', 'obsidian')),
  source_doc_id uuid,
  imagem text,
  print text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_track_questions_track on public.track_questions(track_id);
create index if not exists idx_track_questions_user_track on public.track_questions(user_id, track_id);

-- 4. Segundo Cérebro (Espelho bidirecional do Vault Obsidian)
create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  topic_id text,
  title text not null,
  relative_path text not null,
  doc_type text not null default 'conceito' check (doc_type in ('conceito', 'resumo', 'erro', 'syllabus', 'lei_norma', 'codigo', 'moc')),
  content_md text not null,
  tags text[] not null default '{}',
  wikilinks text[] not null default '{}',
  content_hash text not null,
  source_origin text not null default 'app' check (source_origin in ('obsidian', 'app', 'ai_agent', 'builtin_syllabus')),
  search_vector tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(content_md, '')), 'B')
  ) stored,
  last_synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, relative_path)
);

create index if not exists idx_knowledge_docs_search_vector on public.knowledge_documents using gin(search_vector);
create index if not exists idx_knowledge_docs_tags on public.knowledge_documents using gin(tags);
create index if not exists idx_knowledge_docs_user_track on public.knowledge_documents(user_id, track_id);

-- 5. Observabilidade e Histórico dos Grafos LangGraph
create table if not exists public.agent_graph_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text,
  graph_name text not null,
  thread_id text not null,
  input_summary text not null,
  trace_steps jsonb not null default '[]'::jsonb,
  provider_used text,
  status text not null default 'completed',
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_agent_graph_runs_user_created on public.agent_graph_runs(user_id, created_at desc);

-- 6. Row Level Security (RLS)
alter table public.study_tracks enable row level security;
alter table public.track_topics enable row level security;
alter table public.track_questions enable row level security;
alter table public.knowledge_documents enable row level security;
alter table public.agent_graph_runs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'study_tracks' and policyname = 'study_tracks_select'
  ) then
    create policy "study_tracks_select" on public.study_tracks
      for select using (is_builtin = true or auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'study_tracks' and policyname = 'study_tracks_insert'
  ) then
    create policy "study_tracks_insert" on public.study_tracks
      for insert with check (auth.uid() = user_id and is_builtin = false);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'study_tracks' and policyname = 'study_tracks_update'
  ) then
    create policy "study_tracks_update" on public.study_tracks
      for update using (auth.uid() = user_id and is_builtin = false)
      with check (auth.uid() = user_id and is_builtin = false);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'study_tracks' and policyname = 'study_tracks_delete'
  ) then
    create policy "study_tracks_delete" on public.study_tracks
      for delete using (auth.uid() = user_id and is_builtin = false);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'track_topics' and policyname = 'track_topics_select'
  ) then
    create policy "track_topics_select" on public.track_topics
      for select using (user_id is null or auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'track_topics' and policyname = 'track_topics_insert'
  ) then
    create policy "track_topics_insert" on public.track_topics
      for insert with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'track_topics' and policyname = 'track_topics_update'
  ) then
    create policy "track_topics_update" on public.track_topics
      for update using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'track_topics' and policyname = 'track_topics_delete'
  ) then
    create policy "track_topics_delete" on public.track_topics
      for delete using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'track_questions' and policyname = 'track_questions_all'
  ) then
    create policy "track_questions_all" on public.track_questions
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'knowledge_documents' and policyname = 'knowledge_documents_all'
  ) then
    create policy "knowledge_documents_all" on public.knowledge_documents
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'agent_graph_runs' and policyname = 'agent_graph_runs_all'
  ) then
    create policy "agent_graph_runs_all" on public.agent_graph_runs
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;
