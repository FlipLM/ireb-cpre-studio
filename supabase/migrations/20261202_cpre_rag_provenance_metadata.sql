-- Cortex Studio: Provenance, Escopo de Recuperação, Licenças e Busca Bilíngue (PT/EN)
-- Migração 100% aditiva e idempotente (zero instruções DROP/DELETE).

-- 1. Metadados de proveniência, escopo, elegibilidade e índice FTS em inglês na Camada 1
alter table public.knowledge_chunks
  add column if not exists source_id text,
  add column if not exists record_id text,
  add column if not exists retrieval_scope text not null default 'foundation_supplement',
  add column if not exists rag_ingest boolean not null default true,
  add column if not exists is_official boolean not null default false,
  add column if not exists language text not null default 'pt-BR',
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.knowledge_chunks
  add column if not exists search_vector_en tsvector generated always as (
    setweight(to_tsvector('english', coalesce(chapter_title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(content, '')), 'B')
  ) stored;

create index if not exists idx_knowledge_chunks_scope
  on public.knowledge_chunks(track_id, retrieval_scope, rag_ingest);

create index if not exists idx_knowledge_chunks_source_id
  on public.knowledge_chunks(user_id, track_id, source_id);

create index if not exists idx_knowledge_chunks_search_vector_en
  on public.knowledge_chunks using gin(search_vector_en);

-- 2. Catálogo persistente de fontes com autoria, licença, versão, escopo e hash
create table if not exists public.rag_source_registry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null references public.study_tracks(id) on delete cascade,
  source_id text not null,
  title text not null,
  authors text[] not null default '{}',
  publisher text not null default '',
  source_version text not null default '',
  syllabus_target text not null default '',
  language text not null default 'en',
  license text not null default '',
  license_url text,
  rights_evidence_url text,
  source_url text,
  raw_path text,
  sha256 text,
  is_official boolean not null default false,
  rag_ingest boolean not null default false,
  retrieval_scope text not null,
  review_status text not null default 'pending_review',
  record_count integer not null default 0,
  imported_chunk_count integer not null default 0,
  rights_notes text not null default '',
  verified_on text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, track_id, source_id)
);

create index if not exists idx_rag_source_registry_user_track
  on public.rag_source_registry(user_id, track_id, retrieval_scope, rag_ingest);

-- 3. Trilha de auditoria para alterações de fonte, hash ou licença antes de reativação
create table if not exists public.rag_source_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  track_id text not null,
  source_id text not null,
  change_type text not null,
  previous_sha256 text,
  new_sha256 text,
  previous_license text,
  new_license text,
  review_status text not null default 'pending_review',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_rag_source_reviews_user_track
  on public.rag_source_reviews(user_id, track_id, created_at desc);

-- 4. RLS Policies para rag_source_registry e rag_source_reviews
alter table public.rag_source_registry enable row level security;
alter table public.rag_source_reviews enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'rag_source_registry' and policyname = 'rag_source_registry_all'
  ) then
    create policy "rag_source_registry_all" on public.rag_source_registry
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'rag_source_reviews' and policyname = 'rag_source_reviews_all'
  ) then
    create policy "rag_source_reviews_all" on public.rag_source_reviews
      for all using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;

-- 5. RPC híbrida com filtro de escopo, rag_ingest = true e FTS bilíngue (PT + EN)
create or replace function public.match_knowledge_chunks_scoped(
  query_embedding vector(768),
  query_text text,
  p_track_id text,
  p_match_count int default 16,
  p_alpha float default 0.55,
  p_allowed_scopes text[] default ARRAY['official_core', 'foundation_supplement']
)
returns table (
  id uuid,
  chapter_title text,
  relative_path text,
  content text,
  wikilinks text[],
  source_id text,
  record_id text,
  retrieval_scope text,
  is_official boolean,
  language text,
  metadata jsonb,
  similarity float,
  lexical_rank float,
  hybrid_score float
)
language sql
stable
security invoker
as $$
  with q as (
    select
      websearch_to_tsquery('portuguese', coalesce(query_text, '')) as tsq_pt,
      websearch_to_tsquery('english', coalesce(query_text, '')) as tsq_en
  ),
  scored as (
    select
      kc.id,
      kc.chapter_title,
      kc.relative_path,
      kc.content,
      kc.wikilinks,
      kc.source_id,
      kc.record_id,
      kc.retrieval_scope,
      kc.is_official,
      kc.language,
      kc.metadata,
      case
        when kc.embedding is not null then greatest(0.0, 1.0 - (kc.embedding <=> query_embedding))::float
        else 0.0::float
      end as similarity,
      greatest(
        coalesce(ts_rank_cd(kc.search_vector, q.tsq_pt), 0.0),
        coalesce(ts_rank_cd(kc.search_vector_en, q.tsq_en), 0.0)
      )::float as lexical_rank
    from public.knowledge_chunks kc, q
    where kc.track_id = p_track_id
      and kc.rag_ingest = true
      and kc.retrieval_scope = any(coalesce(p_allowed_scopes, ARRAY['official_core', 'foundation_supplement']))
  )
  select
    s.id,
    s.chapter_title,
    s.relative_path,
    s.content,
    s.wikilinks,
    s.source_id,
    s.record_id,
    s.retrieval_scope,
    s.is_official,
    s.language,
    s.metadata,
    s.similarity,
    s.lexical_rank,
    (
      coalesce(p_alpha, 0.55) * s.similarity +
      (1.0 - coalesce(p_alpha, 0.55)) * least(1.0, s.lexical_rank * 2.5) +
      (case when s.is_official then 0.04 else 0.0 end)
    )::float as hybrid_score
  from scored s
  order by hybrid_score desc, s.similarity desc
  limit greatest(1, least(p_match_count, 40));
$$;

-- Atualiza a assinatura existente de match_knowledge_chunks_hybrid (mesmos 5 parâmetros) para respeitar rag_ingest/escopo
create or replace function public.match_knowledge_chunks_hybrid(
  query_embedding vector(768),
  query_text text,
  p_track_id text,
  p_match_count int default 16,
  p_alpha float default 0.55
)
returns table (
  id uuid,
  chapter_title text,
  relative_path text,
  content text,
  wikilinks text[],
  similarity float,
  lexical_rank float,
  hybrid_score float
)
language sql
stable
security invoker
as $$
  select
    s.id,
    s.chapter_title,
    s.relative_path,
    s.content,
    s.wikilinks,
    s.similarity,
    s.lexical_rank,
    s.hybrid_score
  from public.match_knowledge_chunks_scoped(
    query_embedding,
    query_text,
    p_track_id,
    p_match_count,
    p_alpha,
    ARRAY['official_core', 'foundation_supplement']
  ) s;
$$;
