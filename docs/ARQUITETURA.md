# Arquitetura e Guia de Manutenção — Cortex Studio (ex-CPRE Studio)

## 1. Visão Geral

O **Cortex Studio** é uma plataforma universal de estudos multi-trilhas construída em **Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Supabase (PostgreSQL + RLS)**, integrada de forma bidirecional ao **Obsidian (Segundo Cérebro)** e orquestrada por **LangChain.js + LangGraph.js** (`@langchain/core`, `@langchain/langgraph`, `@langchain/openai`, `@langchain/google-genai`).

A trilha original **IREB CPRE-FL** (45 questões em `data/source/questoes.json`, 18 unidades do Syllabus oficial e módulo RPG *Jornada do Herói*) foi preservada integralmente como Trilha #1 built-in (`ireb-cpre-fl`), convivendo com trilhas ilimitadas criadas pelo usuário (certificações, concursos públicos, tecnologias, idiomas, etc.).

## 2. Arquitetura de Dados (Supabase + SQLite Local para Testes)

### Tabelas Originais Preservadas (`public.*`)
- `user_attempts`, `user_favorites`, `user_notes`, `user_spaced_repetition`, `user_question_topics`, `user_exam_sessions`, `user_exam_session_items`, `user_ai_explanations`, `user_settings`, `ireb_knowledge_base`, `app_keepalive`
- Módulo RPG: `rpg_campaigns`, `rpg_region_maps`, `rpg_heroes`, `rpg_inventory_items`, `rpg_node_resolutions`, `rpg_boss_battles`, `rpg_boss_turns`

### Novas Tabelas Multi-Trilha, Segundo Cérebro, Fila & Auto-RAG BI (`supabase/migrations/`)
- `public.study_tracks` — mundos/trilhas de estudo (com seed built-in `ireb-cpre-fl`), categoria, cor, pasta no vault, persona do tutor, regras da banca e `active_rag_config` (configuração vencedora aplicada automaticamente pelo Agente Auto-RAG).
- `public.track_topics` — tópicos/matérias por trilha.
- `public.track_questions` — questões manuais, importadas via JSON ou geradas pelo LangGraph por trilha.
- `public.knowledge_documents` — espelho na nuvem do Vault Obsidian com `search_vector` (`tsvector` português), `tags`, `wikilinks` e `content_hash`.
- `public.knowledge_chunks` — Camada 1 do RAG (pgvector `vector(768)` + índice HNSW + `tsvector` + RPC `match_knowledge_chunks`), armazenando chunks finos (~1000 chars, overlap 150) por capítulo sem descarte de conteúdo.
- `public.ingestion_jobs` e `public.ingestion_job_items` — fila resiliente em Postgres para apostilas grandes, processando capítulo por capítulo sem timeout HTTP.
- `public.rag_eval_runs` — auditoria histórica das execuções do Agente Especialista Auto-RAG, métricas das 5 estratégias, relatório executivo BI e auditoria por questão.
- `public.agent_graph_runs` — histórico auditável de execuções dos grafos LangGraph (nós, tempos, provedor usado).
- `public.study_plans` e `public.study_plan_items` — módulo **Cronograma & Planejamento META** multi-trilhas com visão Calendário, Kanban (estilo Trello), explicações Markdown, PDFs em `public/study-guides/`, videoaulas, referências oficiais e checklists persistidos com RLS (`supabase/migrations/20261204_study_planner_meta.sql`).

## 3. Segundo Cérebro (Obsidian Vault Bidirecional)

- Caminho padrão configurado via `OBSIDIAN_VAULT_PATH`: `C:\Users\filip\Documents\Segundo-Cerebro`.
- Estrutura do Vault:
  - `00-Home-Segundo-Cerebro.md` — MOC principal
  - `00-Inbox/` — capturas rápidas
  - `10-Trilhas/<slug>/` — mundo isolado por trilha (`Syllabus/`, `Conceitos/`, `Materiais/`, `Erros-e-Pegadinhas/`, `_MOC-*.md`)
  - `20-Templates/` — templates de conceito, erro de questão e MOC
  - `90-Anexos/` — anexos
- Módulos em `src/lib/obsidian/`:
  - `markdown.ts` — parser e serializador de frontmatter YAML, `[[wikilinks]]`, `#tags` e hash SHA-256.
  - `vault-sync.ts` — sincronização bidirecional segura (anti path-traversal) entre disco local e `knowledge_documents` no Supabase.

## 4. Motor Oficial LangChain.js + LangGraph.js (`src/lib/ai/`)

- `src/lib/ai/langchain/model-factory.ts` — cascata gratuita via `ChatOpenAI` (Groq, Cerebras, OpenRouter `:free`) e `ChatGoogleGenerativeAI` (Gemini), com suporte a `withStructuredOutput(Zod)` e fallback JSON.
- `src/lib/ai/langchain/chunker.ts` — segmentação em chunks RAG (~1000 chars, overlap 150) e divisão estrutural por capítulos para fila.
- `src/lib/ai/langchain/embeddings.ts` — geração de vetores `768d` (Gemini `text-embedding-004`/`gemini-embedding-001` com fallback determinístico 768d enriquecido com radicais PT e bigramas) + similaridade de cosseno.
- `src/lib/ai/langchain/retriever.ts` — `SecondBrainRetriever` (estende `BaseRetriever`) com RAG Pro v2: deduplicação de corpus, remoção de frontmatter YAML, BM25 com IDF e stemming em português, expansão corrigida de grafo `[[wikilinks]]`, busca híbrida nativa SQL (`match_knowledge_chunks_hybrid` — `pgvector` HNSW + `ts_rank_cd`) e 6 estratégias (`lexical_fts`, `semantic_vector`, `hybrid_rrf`, `hyde_hybrid`, `hybrid_wikilink_graph`, `hybrid_rerank_pro` com Two-Stage Precision Reranker).
- `src/lib/ai/queue/ingestion-queue.ts` — fila persistente em Postgres para ingestão de apostilas grandes capítulo a capítulo (`enqueueTrackIngestionJob`, `processNextIngestionQueueStep`) + *Contextual Retrieval* e `reindexTrackChunks`.
- `src/lib/ai/graphs/`:
  1. `tutor-graph.ts` (`tutor_graph`): `diagnose_question → retrieve_second_brain → draft_explanation → audit_fidelity → compose_a2ui_surface` (loop condicional de Reflection até 2 ciclos; respeita `activeRagConfig` e gera superfície declarativa A2UI v1.0).
  2. `professor-graph.ts` (`professor_graph`): `classify_intent → retrieve_second_brain → compose_reply → anti_leak_guard` (com `MemorySaver` e guardrail anti-vazamento de gabarito; respeita `activeRagConfig`).
  3. `question-generator-graph.ts` (`question_generator_graph`): `load_context → extract_blueprint → generate_questions → review_questions` (loop de revisão de coerência; protegido por gate obrigatório exigindo base destrinchada na trilha; respeita `activeRagConfig`).
  4. `obsidian-distiller-graph.ts` (`obsidian_distiller_graph`): `discover_wikilinks → synthesize_note → persist_and_sync`.
  5. `track-ingestion-graph.ts` (`track_ingestion_graph`): `chunk_source_material → extract_curriculum_and_topics → decompose_atomic_notes → persist_track_brain` (ingere PDF/MD/TXT via `unpdf`, extrai tópicos + notas atômicas conectadas por `[[wikilinks]]` + `_MOC` no Obsidian e libera o gerador de questões).
  6. `rag-optimizer-graph.ts` (`rag_optimizer_graph`): `index_and_prepare_corpus → build_golden_dataset → run_strategy_benchmark → select_winner_and_apply → compose_bi_report` (Agente Especialista Auto-RAG que avalia as 6 estratégias com LLM-as-a-Judge, aplica a vencedora e gera relatório executivo de BI).

## 5. Mapa de Rotas e APIs

### Páginas (Frontend)
- `/` — Visão Geral filtrada pela Trilha Ativa (`TrackContext`)
- `/cronograma` — Cronograma & Planejamento META (Calendário mensal, Kanban arrastável estilo Trello, Semanas, Estúdio do Dia com explicações Markdown, PDFs didáticos em `public/study-guides/`, videoaulas e geração de cronogramas com IA)
- `/estudar` — Modo Estudo com Tutor LangGraph, Mentor Socrático e botão "Salvar erro no Obsidian"
- `/trilhas` — Gestão e criação de Trilhas (Mundos de Estudo) com templates rápidos e Fila de Ingestão por Capítulos
- `/cerebro` — Obsidian Hub (Sync bidirecional, Editor/Preview Markdown com `[[wikilinks]]`, Grafo SVG e Destilador LangGraph)
- `/gerador` — Estúdio de Questões (Gerador LangGraph, Cadastro Manual/JSON e LangGraph Inspector)
- `/rag-lab` — Painel Executivo de BI & Agente Especialista Auto-RAG (benchmark automático das 6 estratégias, gráficos Recharts, relatório comparativo, auditoria por questão e exportação `.csv` para Power BI)
- `/simulados`, `/simulados/[id]`, `/simulados/[id]/resultado` — Simulados multi-trilha
- `/questoes`, `/revisao`, `/favoritas`, `/relatorios`, `/configuracoes`, `/rpg`

### Novas API Routes
- `GET / POST /api/tracks`, `GET / PATCH / DELETE /api/tracks/[id]` e `POST /api/tracks/[id]/ingest` (ingestão Knowledge-First de PDF/MD/TXT)
- `GET / POST /api/planner`, `PATCH / DELETE /api/planner/items/[id]` e `POST /api/planner/generate` — CRUD do Cronograma META, movimentação Kanban, checklists e geração de planos via LangChain/fallback
- `GET / POST /api/tracks/[id]/ingest-queue` e `POST /api/tracks/[id]/ingest-queue/[jobId]/step` (fila capítulo por capítulo para apostilas grandes)
- `POST / DELETE /api/tracks/[id]/questions`
- `GET / POST /api/brain/documents` e `GET / PATCH / DELETE /api/brain/documents/[id]`
- `GET / POST /api/brain/sync`
- `GET / POST /api/brain/import-package` (inspeciona e sincroniza de forma incremental por hash SHA-256 o pacote `CPRE_FL_RAG_2026-12-02` no Supabase)
- `POST /api/brain/distill`
- `POST /api/ai/generate-questions` (retorna HTTP 422 `KNOWLEDGE_BASE_REQUIRED` se a trilha não tiver base no Segundo Cérebro)
- `GET / POST / PATCH /api/ai/rag-optimize` (executa o Agente Auto-RAG, lista histórico de runs BI e aplica configuração vencedora)
- `GET /api/ai/graph-runs`

## 6. Integração do Pacote Acadêmico CPRE-FL (`CPRE_FL_RAG_2026-12-02`)

### Contrato Canônico de Ingestão e Portabilidade
- **Representação única por fonte (`one_representation_per_source: true`)**: apenas `data/knowledge/cpre-fl-rag-package/corpus-eligible.jsonl` (**756 registros elegíveis**: 697 `foundation_supplement` + 59 `advanced`) entra no pipeline de recuperação vetorial/BM25, evitando duplicação entre JSONL, Markdown e PDFs.
- **Avaliação isolada**: os **26 casos** de `avaliacao/casos_rag.json` ficam isolados em `data/evaluations/cpre-fl-rag-cases.json` (fora de `data/knowledge/` e fora do retrieval).
- **Simulados oficiais preservados sem re-embedding**: os 3 PDFs oficiais IREB ficam em `90-Anexos/ireb-simulados/` no Vault Obsidian, catalogados no hub `_MOC-Biblioteca-Academica-IREB.md` (`doc_type: moc`, ignorado no chunking/RAG).

### Governança de Escopos, Quarentena e Atribuição
- **`official_core`**: base curricular oficial local da trilha (`ireb-cpre-fl`), soberana para regras da prova.
- **`foundation_supplement` (23 fontes / 697 registros)**: corpus padrão complementar do Tutor e Professor com atribuição obrigatória e localizador verificável (`p. X`, `lâmina X` ou `mm:ss–mm:ss`).
- **`advanced` (4 fontes / 59 registros — opt-in)**: AOM, CPN I/II e RE-L09 Formal, habilitado apenas por parâmetro `includeAdvanced` ou detecção de intenção avançada.
- **`needs_review` (19 fontes / 490 registros — quarentena)** e **50 fontes excluídas** (`46 catalog_only`, `3 assessment_reference`, `1 provenance`): bloqueados antes da indexação e filtrados na consulta.

### Banco de Dados, Recuperação Bilíngue e Segurança (`supabase/migrations/20261202_cpre_rag_provenance_metadata.sql`)
- `public.knowledge_chunks` estendida com `source_id`, `record_id`, `retrieval_scope`, `rag_ingest`, `is_official`, `language`, `metadata` (`jsonb`) e `search_vector_en` (`tsvector` inglês).
- Novas tabelas `public.rag_source_registry` e `public.rag_source_reviews` (protegidas por RLS `auth.uid() = user_id`), populadas com todas as **96 fontes** do catálogo.
- Nova RPC `public.match_knowledge_chunks_scoped(...)` que combina busca híbrida PT + EN e impõe `rag_ingest = true` e `retrieval_scope = ANY(p_allowed_scopes)`.
- Módulos de aplicação: `src/lib/ai/langchain/bilingual-lexicon.ts` (expansão PT↔EN via `lexico_busca_pt_en.json` de 71 termos), `src/lib/ai/langchain/cpre-package-loader.ts`, filtro estrito + reranking cross-lingual em `src/lib/ai/langchain/retriever.ts` e instruções anti-prompt-injection e distinção oficial-vs-complemento em `tutor-graph.ts` e `professor-graph.ts`.

### Interface Generativa A2UI v1.0 no Tutor (`cortex.study.v1`)
- **Protocolo e Catálogo (`src/lib/a2ui/catalog.ts`)**: valida mensagens `createSurface`, `updateDataModel`, `updateComponents` e `deleteSurface` com `@catalogId: "cortex.study.v1"`, ponteiros `@path:/...`, chamadas tipadas `@call` (`save_to_second_brain`, `regenerate_tutor`) e proteção Zod contra componentes não autorizados ou injeção de `<script>`.
- **Compositor e Grafo (`src/lib/a2ui/tutor-surface-builder.ts` + nó `compose_a2ui_surface` em `tutor-graph.ts`)**: gera comparativo **Base Oficial vs. Complemento Acadêmico**, **Matriz de Alternativas**, **Mini-quiz interativo** de fixação, cards de memorização e **ActionBar** pré-preenchida com `#tags` e `[[wikilinks]]`.
- **Persistência e Renderer (`supabase/migrations/20261202_a2ui_tutor_surfaces.sql`, `src/components/a2ui/A2UISurfaceRenderer.tsx`, `QuestionTutorPanel.tsx`)**: armazena `a2ui_messages` (`jsonb`) em `public.user_ai_explanations` (com síntese retroativa automática em `cloudGetQuestionDetail`) e renderiza nativamente em React/Tailwind com alternância para **Texto clássico** e inspetor JSON.

## 7. Execução e Verificação

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev   # http://localhost:3045
```
