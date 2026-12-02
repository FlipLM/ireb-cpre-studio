-- Cortex Studio: Ingestão em 2 Camadas (pgvector), Fila de Processamento e Agente Auto-RAG + BI
-- Migração 100% aditiva e idempotente (zero instruções DROP).

-- 1. Ativar extensão pgvector
create extension if not exists vector;

-- 2. Configuração RAG ativa por trilha
alter table public.study_tracks
  add column if not exists active_rag_config jsonb not null default '{"strategy":"hybrid_rrf","topK":5,"chunkSize":1000,"chunkOverlap":150,"autoSelected":false}'::jsonb;

-- 3. Camada 1: Chunks granulares (~1000 chars) + FTS + Vetor 768d
create table if not exists public.knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  source_doc_id uuid references public.knowledge_documents(id) on delete cascade,
  source_label text not null default '',
  chapter_title text not null default '',
  relative_path text not null default '',
  chunk_index integer not null default 0,
  content text not null,
  content_hash text not null,
  wikilinks text[] not null default '{}',
  embedding vector(768),
  search_vector tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(chapter_title, '')), 'A') ||
    setweight(to_tsvector('portuguese', coalesce(content, '')), 'B')
  ) stored,
  created_at timestamptz not null default now(),
  unique (user_id, track_id, content_hash)
);

create index if not exists idx_knowledge_chunks_user_track on public.knowledge_chunks(user_id, track_id);
create index if not exists idx_knowledge_chunks_search_vector on public.knowledge_chunks using gin(search_vector);
create index if not exists idx_knowledge_chunks_embedding_hnsw on public.knowledge_chunks using hnsw (embedding vector_cosine_ops);

-- Função RPC para busca semântica vetorial (respeita RLS via security invoker)
create or replace function public.match_knowledge_chunks(
  query_embedding vector(768),
  p_track_id text,
  p_match_count int default 8
)
returns table (
  id uuid,
  chapter_title text,
  relative_path text,
  content text,
  wikilinks text[],
  similarity float
)
language sql
stable
security invoker
as $$
  select
    kc.id,
    kc.chapter_title,
    kc.relative_path,
    kc.content,
    kc.wikilinks,
    1 - (kc.embedding <=> query_embedding) as similarity
  from public.knowledge_chunks kc
  where kc.track_id = p_track_id
    and kc.embedding is not null
  order by kc.embedding <=> query_embedding
  limit greatest(1, least(p_match_count, 30));
$$;

-- 4. Fila persistente no Postgres para apostilas/PDFs grandes (Map-Reduce por capítulo)
create table if not exists public.ingestion_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  source_label text not null default 'Material',
  status text not null default 'queued' check (status in ('queued', 'running', 'completed', 'paused', 'failed')),
  total_chars integer not null default 0,
  total_chunks integer not null default 0,
  total_chapters integer not null default 0,
  completed_chapters integer not null default 0,
  notes_created integer not null default 0,
  topics_created integer not null default 0,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ingestion_jobs_user_track on public.ingestion_jobs(user_id, track_id, created_at desc);

create table if not exists public.ingestion_job_items (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ingestion_jobs(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  chapter_index integer not null,
  chapter_title text not null,
  chapter_text text not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  attempts integer not null default 0,
  error_message text,
  generated_notes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_ingestion_job_items_job on public.ingestion_job_items(job_id, chapter_index);

-- 5. Histórico de Otimizações e Relatórios BI do Agente Auto-RAG
create table if not exists public.rag_eval_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  status text not null default 'completed',
  dataset_size integer not null default 0,
  chunks_indexed integer not null default 0,
  winner_strategy text not null,
  winner_config jsonb not null default '{}'::jsonb,
  baseline_score real not null default 0,
  winner_score real not null default 0,
  gain_percent real not null default 0,
  candidates_metrics jsonb not null default '[]'::jsonb,
  per_question_audit jsonb not null default '[]'::jsonb,
  executive_report jsonb not null default '{}'::jsonb,
  applied_to_track boolean not null default true,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_rag_eval_runs_user_track on public.rag_eval_runs(user_id, track_id, created_at desc);

-- 6. RLS Policies
alter table public.knowledge_chunks enable row level security;
alter table public.ingestion_jobs enable row level security;
alter table public.ingestion_job_items enable row level security;
alter table public.rag_eval_runs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'knowledge_chunks' and policyname = 'knowledge_chunks_all'
  ) then
    create policy "knowledge_chunks_all" on public.knowledge_chunks
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'ingestion_jobs' and policyname = 'ingestion_jobs_all'
  ) then
    create policy "ingestion_jobs_all" on public.ingestion_jobs
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'ingestion_job_items' and policyname = 'ingestion_job_items_all'
  ) then
    create policy "ingestion_job_items_all" on public.ingestion_job_items
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'rag_eval_runs' and policyname = 'rag_eval_runs_all'
  ) then
    create policy "rag_eval_runs_all" on public.rag_eval_runs
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;
