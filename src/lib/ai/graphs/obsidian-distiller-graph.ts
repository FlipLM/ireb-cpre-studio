import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  invokeStructuredWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import {
  computeMarkdownHash,
  extractWikilinks,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import {
  buildNoteRelativePath,
  isLocalVaultAvailable,
  writeNoteToLocalVault,
} from '@/lib/obsidian/vault-sync';
import { recordGraphRun } from '@/lib/ai/graphs/trace-store';
import type {
  GraphTraceStep,
  KnowledgeDocType,
  KnowledgeDocument,
  QuestionWithProgress,
  StudyTrack,
} from '@/types/domain';

const DistilledNoteSchema = z.object({
  title: z.string().min(3).max(90),
  docType: z.enum(['conceito', 'resumo', 'erro', 'syllabus', 'lei_norma', 'codigo']),
  tags: z.array(z.string()).min(1).max(8),
  wikilinks: z.array(z.string()).max(8),
  bodyMarkdown: z.string().min(30),
});

export interface ObsidianDistillResult {
  document: KnowledgeDocument | null;
  relativePath: string;
  contentMd: string;
  title: string;
  writtenToLocalVault: boolean;
  providerUsed: string;
  trace: GraphTraceStep[];
}

const DistillState = Annotation.Root({
  track: Annotation<StudyTrack>(),
  mode: Annotation<'from_question_error' | 'from_raw_content'>(),
  topicId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  rawContent: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  preferredTitle: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  question: Annotation<QuestionWithProgress | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  persistToStorage: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => true,
  }),
  supabase: Annotation<SupabaseClient | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  userId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  existingTitles: Annotation<string[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  synthesized: Annotation<z.infer<typeof DistilledNoteSchema> | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  relativePath: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  contentMd: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  savedDoc: Annotation<KnowledgeDocument | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  writtenToLocalVault: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => false,
  }),
  providerUsed: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'obsidian-estruturado-local',
  }),
  trace: Annotation<GraphTraceStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

function buildDeterministicNote(state: typeof DistillState.State): z.infer<typeof DistilledNoteSchema> {
  const mocName = `_MOC-${state.track.slug.toUpperCase()}`;
  if (state.mode === 'from_question_error' && state.question) {
    const q = state.question;
    const topic = q.progress.topicName ?? state.track.title;
    return {
      title: state.preferredTitle || `Erro-${q.codigo}-${topic}`.slice(0, 70),
      docType: 'erro',
      tags: ['erro', 'revisao', state.track.slug],
      wikilinks: [mocName, ...state.existingTitles.slice(0, 2)],
      bodyMarkdown: [
        `## Questão ${q.codigo} — ${topic}`,
        '',
        `### Enunciado`,
        q.enunciado,
        '',
        `### Gabarito Oficial`,
        `\`${JSON.stringify(q.resposta_correta)}\``,
        '',
        `### Explicação & Ponto de Atenção`,
        q.explicacao || 'Revisar definição central no material da trilha.',
      ].join('\n'),
    };
  }

  return {
    title: state.preferredTitle || `Nota-${state.track.title}`,
    docType: 'conceito',
    tags: [state.track.slug, state.track.category, 'segundo-cerebro'],
    wikilinks: [mocName, ...state.existingTitles.slice(0, 3)],
    bodyMarkdown: [
      `## Síntese`,
      '',
      state.rawContent.trim() || 'Conteúdo capturado no Cortex Studio.',
    ].join('\n'),
  };
}

const distillWorkflow = new StateGraph(DistillState)
  .addNode('discover_wikilinks', async (state) => {
    const start = Date.now();
    const titles = new Set<string>();

    if (state.supabase) {
      try {
        const { data } = await state.supabase
          .from('knowledge_documents')
          .select('title')
          .eq('track_id', state.track.id)
          .limit(35);
        for (const row of data ?? []) {
          if (row.title) titles.add(String(row.title));
        }
      } catch {
        // segue
      }
    }

    const list = Array.from(titles);
    return {
      existingTitles: list,
      trace: [
        {
          node: 'discover_wikilinks',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `${list.length} nota(s) existente(s) mapeada(s) para [[wikilinks]]`,
        },
      ],
    };
  })
  .addNode('synthesize_note', async (state) => {
    const start = Date.now();
    if (!isAnyLangChainProviderConfigured()) {
      const deterministic = buildDeterministicNote(state);
      return {
        synthesized: deterministic,
        providerUsed: 'obsidian-estruturado-local',
        trace: [
          {
            node: 'synthesize_note',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: 'Nota estruturada gerada localmente (sem LLM)',
          },
        ],
      };
    }

    try {
      const sourceText =
        state.mode === 'from_question_error' && state.question
          ? [
              `MODO: Nota de Erro / Pegadinha de Questão`,
              `Código: ${state.question.codigo}`,
              `Assunto: ${state.question.progress.topicName ?? state.track.title}`,
              `Enunciado: ${state.question.enunciado}`,
              `Alternativas: ${JSON.stringify(state.question.alternativas)}`,
              `Gabarito: ${JSON.stringify(state.question.resposta_correta)}`,
              `Explicação: ${state.question.explicacao}`,
              state.rawContent ? `Observação adicional do aluno: ${state.rawContent}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : `MODO: Destilação de conteúdo bruto em nota atômica para Obsidian\nTítulo sugerido: ${state.preferredTitle || 'Automático'}\nConteúdo:\n${state.rawContent.slice(0, 7000)}`;

      const res = await invokeStructuredWithLangChain({
        schema: DistilledNoteSchema,
        systemPrompt: [
          `Você é um arquiteto de Segundo Cérebro (Obsidian + Zettelkasten) para a trilha "${state.track.title}".`,
          'Crie uma nota atômica clara, objetiva e excelente para revisão ativa.',
          'Conecte com títulos existentes usando [[Nome da Nota]] dentro do texto e em wikilinks quando fizer sentido.',
          state.mode === 'from_question_error'
            ? 'Use docType="erro", destaque a pegadinha e a regra exata que evita o erro futuro.'
            : 'Escolha o docType mais adequado (conceito, resumo, lei_norma ou codigo).',
        ].join('\n'),
        userPrompt: [
          `Notas já existentes nesta trilha para conectar:\n${state.existingTitles.slice(0, 25).join(' | ') || 'Nenhuma ainda'}`,
          sourceText,
        ].join('\n\n'),
        temperature: 0.3,
        maxTokens: 1800,
      });

      return {
        synthesized: res.data,
        providerUsed: `${res.provider}:${res.modelName}`,
        trace: [
          {
            node: 'synthesize_note',
            status: 'ok',
            durationMs: Date.now() - start,
            summary: `Nota "${res.data.title}" destilada via ${res.displayLabel}`,
          },
        ],
      };
    } catch {
      const deterministic = buildDeterministicNote(state);
      return {
        synthesized: deterministic,
        providerUsed: 'obsidian-estruturado-local',
        trace: [
          {
            node: 'synthesize_note',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: 'Fallback local acionado para destilação da nota',
          },
        ],
      };
    }
  })
  .addNode('persist_and_sync', async (state) => {
    const start = Date.now();
    const note = state.synthesized ?? buildDeterministicNote(state);
    const docType = note.docType as KnowledgeDocType;
    const relativePath = buildNoteRelativePath({
      trackSlug: state.track.slug,
      docType,
      title: note.title,
    });

    const contentMd = serializeMarkdownNote({
      title: note.title,
      trackId: state.track.id,
      topicId: state.topicId ?? state.question?.progress.topicId ?? null,
      docType,
      tags: note.tags,
      wikilinks: note.wikilinks,
      questao: state.question?.codigo ?? null,
      body: note.bodyMarkdown,
    });

    if (!state.persistToStorage) {
      return {
        relativePath,
        contentMd,
        writtenToLocalVault: false,
        trace: [
          {
            node: 'persist_and_sync',
            status: 'skipped',
            durationMs: Date.now() - start,
            summary: 'Execução em modo preview (persistência ignorada)',
          },
        ],
      };
    }

    let writtenToLocalVault = false;
    const vaultStatus = isLocalVaultAvailable();
    if (vaultStatus.available) {
      try {
        writeNoteToLocalVault(relativePath, contentMd, vaultStatus.path);
        writtenToLocalVault = true;
      } catch {
        writtenToLocalVault = false;
      }
    }

    let savedDoc: KnowledgeDocument | null = null;
    if (state.supabase && state.userId) {
      try {
        const now = new Date().toISOString();
        const contentHash = computeMarkdownHash(contentMd);
        const wikilinks = extractWikilinks(contentMd);
        const { data } = await state.supabase
          .from('knowledge_documents')
          .upsert(
            {
              user_id: state.userId,
              track_id: state.track.id,
              topic_id: state.topicId ?? state.question?.progress.topicId ?? null,
              title: note.title,
              relative_path: relativePath,
              doc_type: docType,
              content_md: contentMd,
              tags: note.tags,
              wikilinks,
              content_hash: contentHash,
              source_origin: 'ai_agent',
              last_synced_at: now,
              updated_at: now,
            },
            { onConflict: 'user_id,relative_path' }
          )
          .select('*')
          .single();

        if (data) {
          savedDoc = {
            id: String(data.id),
            userId: String(data.user_id),
            trackId: String(data.track_id),
            topicId: data.topic_id ? String(data.topic_id) : null,
            title: String(data.title),
            relativePath: String(data.relative_path),
            docType: data.doc_type as KnowledgeDocType,
            contentMd: String(data.content_md),
            tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
            wikilinks: Array.isArray(data.wikilinks) ? data.wikilinks.map(String) : [],
            contentHash: String(data.content_hash),
            sourceOrigin: data.source_origin as KnowledgeDocument['sourceOrigin'],
            lastSyncedAt: String(data.last_synced_at),
            createdAt: String(data.created_at),
            updatedAt: String(data.updated_at),
          };
        }
      } catch {
        // segue mesmo se tabela ainda não existir
      }
    }

    return {
      relativePath,
      contentMd,
      savedDoc,
      writtenToLocalVault,
      trace: [
        {
          node: 'persist_and_sync',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `Nota salva (${writtenToLocalVault ? 'Obsidian local + ' : ''}${savedDoc ? 'Supabase' : 'Memória'})`,
          details: relativePath,
        },
      ],
    };
  })
  .addEdge(START, 'discover_wikilinks')
  .addEdge('discover_wikilinks', 'synthesize_note')
  .addEdge('synthesize_note', 'persist_and_sync')
  .addEdge('persist_and_sync', END)
  .compile();

export async function runObsidianDistillerGraph(params: {
  track: StudyTrack;
  mode: 'from_question_error' | 'from_raw_content';
  topicId?: string | null;
  rawContent?: string;
  preferredTitle?: string;
  question?: QuestionWithProgress | null;
  persistToStorage?: boolean;
  supabase?: SupabaseClient | null;
  userId?: string | null;
}): Promise<ObsidianDistillResult> {
  const startedAt = Date.now();
  const finalState = await distillWorkflow.invoke({
    track: params.track,
    mode: params.mode,
    topicId: params.topicId ?? null,
    rawContent: params.rawContent ?? '',
    preferredTitle: params.preferredTitle ?? '',
    question: params.question ?? null,
    persistToStorage: params.persistToStorage !== false,
    supabase: params.supabase ?? null,
    userId: params.userId ?? null,
  });

  await recordGraphRun(params.supabase, params.userId, {
    trackId: params.track.id,
    graphName: 'obsidian_distiller_graph',
    threadId: `distill-${params.track.id}-${Date.now()}`,
    inputSummary:
      params.mode === 'from_question_error'
        ? `Destilar erro da questão ${params.question?.codigo ?? ''}`
        : `Destilar conteúdo em ${params.track.title}`,
    traceSteps: finalState.trace,
    providerUsed: finalState.providerUsed,
    status: 'completed',
    durationMs: Date.now() - startedAt,
  });

  return {
    document: finalState.savedDoc,
    relativePath: finalState.relativePath,
    contentMd: finalState.contentMd,
    title: finalState.synthesized?.title ?? params.preferredTitle ?? 'Nota',
    writtenToLocalVault: finalState.writtenToLocalVault,
    providerUsed: finalState.providerUsed,
    trace: finalState.trace,
  };
}
