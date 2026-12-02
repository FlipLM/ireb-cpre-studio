-- Cortex Studio RAG Pro v2: Busca Híbrida Nativa (pgvector HNSW + FTS Português)
-- Migração 100% aditiva e idempotente (zero instruções DROP).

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
  with q as (
    select websearch_to_tsquery('portuguese', coalesce(query_text, '')) as tsq
  ),
  scored as (
    select
      kc.id,
      kc.chapter_title,
      kc.relative_path,
      kc.content,
      kc.wikilinks,
      case
        when kc.embedding is not null then greatest(0.0, 1.0 - (kc.embedding <=> query_embedding))::float
        else 0.0::float
      end as similarity,
      coalesce(ts_rank_cd(kc.search_vector, q.tsq), 0.0)::float as lexical_rank
    from public.knowledge_chunks kc, q
    where kc.track_id = p_track_id
  )
  select
    s.id,
    s.chapter_title,
    s.relative_path,
    s.content,
    s.wikilinks,
    s.similarity,
    s.lexical_rank,
    (
      coalesce(p_alpha, 0.55) * s.similarity +
      (1.0 - coalesce(p_alpha, 0.55)) * least(1.0, s.lexical_rank * 2.5)
    )::float as hybrid_score
  from scored s
  order by hybrid_score desc, s.similarity desc
  limit greatest(1, least(p_match_count, 40));
$$;
