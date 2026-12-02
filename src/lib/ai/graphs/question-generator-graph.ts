import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  invokeStructuredWithLangChain,
  invokeTextWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import {
  formatRetrievedDocsForPrompt,
  SecondBrainRetriever,
} from '@/lib/ai/langchain/retriever';
import { recordGraphRun } from '@/lib/ai/graphs/trace-store';
import type {
  GeneratedQuestionDraft,
  GraphTraceStep,
  QuestionType,
  StudyTrack,
} from '@/types/domain';

const GeneratedItemSchema = z.object({
  enunciado: z.string().min(15),
  tipo: z.enum(['unica', 'multipla']),
  alternativas: z.object({
    A: z.string().min(2),
    B: z.string().min(2),
    C: z.string().min(2),
    D: z.string().min(2),
    E: z.string().optional(),
  }),
  respostaCorreta: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  explicacao: z.string().min(15),
});

const GeneratedBatchSchema = z.object({
  questions: z.array(GeneratedItemSchema).min(1).max(12),
});

export interface QuestionGeneratorResult {
  drafts: GeneratedQuestionDraft[];
  blueprint: string;
  providerUsed: string;
  trace: GraphTraceStep[];
}

const GeneratorState = Annotation.Root({
  track: Annotation<StudyTrack>(),
  topicId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  topicName: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'Geral',
  }),
  sourceContent: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  documentIds: Annotation<string[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  count: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 3,
  }),
  questionStyle: Annotation<'unica' | 'multipla' | 'mista'>({
    reducer: (_, b) => b,
    default: () => 'unica',
  }),
  difficulty: Annotation<'basico' | 'intermediario' | 'avancado'>({
    reducer: (_, b) => b,
    default: () => 'intermediario',
  }),
  supabase: Annotation<SupabaseClient | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  userId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  resolvedContext: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  blueprint: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  drafts: Annotation<GeneratedQuestionDraft[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  reviewPassed: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => false,
  }),
  reviewFeedback: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  revisionCount: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0,
  }),
  providerUsed: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'local-template',
  }),
  trace: Annotation<GraphTraceStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

function sanitizeAlternativas(raw: Record<string, string | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['A', 'B', 'C', 'D', 'E']) {
    const val = raw[key];
    if (val && val.trim()) {
      out[key] = val.trim();
    }
  }
  return out;
}

const generatorWorkflow = new StateGraph(GeneratorState)
  .addNode('load_context', async (state) => {
    const start = Date.now();
    const parts: string[] = [];

    if (state.sourceContent.trim()) {
      parts.push(`CONTEÚDO FORNECIDO PELO USUÁRIO:\n${state.sourceContent.trim()}`);
    }

    if (state.supabase && state.documentIds.length > 0) {
      try {
        const { data } = await state.supabase
          .from('knowledge_documents')
          .select('title, doc_type, content_md')
          .in('id', state.documentIds);

        if (Array.isArray(data) && data.length > 0) {
          parts.push(
            'NOTAS SELECIONADAS DO SEGUNDO CÉREBRO:\n' +
              data
                .map(
                  (d) =>
                    `### ${String(d.title)} [${String(d.doc_type)}]\n${String(d.content_md).slice(0, 3500)}`
                )
                .join('\n\n')
          );
        }
      } catch {
        // segue para retriever
      }
    }

    if (parts.length === 0 || state.documentIds.length === 0) {
      const retriever = new SecondBrainRetriever({
        supabase: state.supabase,
        userId: state.userId,
        trackId: state.track.id,
        topicId: state.topicId,
        maxDocs: Math.max(8, state.track.activeRagConfig?.topK ?? 8),
        strategy: state.track.activeRagConfig?.strategy ?? 'hybrid_rrf',
      });
      const docs = await retriever.invoke(`${state.topicName} ${state.sourceContent.slice(0, 600)}`);
      if (docs.length > 0) {
        parts.push(`SEGUNDO CÉREBRO RELACIONADO:\n${formatRetrievedDocsForPrompt(docs)}`);
      }
    }

    const resolvedContext = (
      parts.join('\n\n===\n\n') ||
      `Trilha: ${state.track.title} — Tópico: ${state.topicName}. ${state.track.description}`
    ).slice(0, 24000);

    return {
      resolvedContext,
      trace: [
        {
          node: 'load_context',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `Contexto consolidado (${resolvedContext.length} caracteres)`,
        },
      ],
    };
  })
  .addNode('extract_blueprint', async (state) => {
    const start = Date.now();
    if (!isAnyLangChainProviderConfigured()) {
      const bp = `Foco em ${state.topicName} (${state.track.title}), nível ${state.difficulty}, ${state.count} questão(ões).`;
      return {
        blueprint: bp,
        trace: [
          {
            node: 'extract_blueprint',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: bp,
          },
        ],
      };
    }

    try {
      const res = await invokeTextWithLangChain({
        systemPrompt: `Você é um designer instrucional de provas para "${state.track.title}" (${state.track.category}). Extraia uma matriz objetiva de avaliação (conceitos centrais, distinções terminológicas e pegadinhas de prova) em até 8 linhas.`,
        userPrompt: `Regras da banca: ${state.track.examRules || 'Padrão de prova objetiva rigorosa'}\nTópico: ${state.topicName}\nDificuldade: ${state.difficulty}\n\nBase:\n${state.resolvedContext.slice(0, 5000)}`,
        temperature: 0.25,
        maxTokens: 500,
      });
      return {
        blueprint: res.text,
        trace: [
          {
            node: 'extract_blueprint',
            status: 'ok',
            durationMs: Date.now() - start,
            summary: `Matriz de avaliação extraída via ${res.displayLabel}`,
            details: res.text.slice(0, 220),
          },
        ],
      };
    } catch {
      const bp = `Matriz padrão para ${state.topicName} (${state.difficulty}).`;
      return {
        blueprint: bp,
        trace: [
          {
            node: 'extract_blueprint',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: bp,
          },
        ],
      };
    }
  })
  .addNode('generate_questions', async (state) => {
    const start = Date.now();
    const targetCount = Math.max(1, Math.min(50, state.count));

    if (!isAnyLangChainProviderConfigured()) {
      return {
        drafts: [],
        providerUsed: 'sem-provedor',
        revisionCount: state.revisionCount + 1,
        trace: [
          {
            node: 'generate_questions',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: 'Nenhuma API de IA configurada para gerar questões inéditas',
          },
        ],
      };
    }

    const styleRule =
      state.questionStyle === 'unica'
        ? 'Todas as questões devem ser tipo="unica" com respostaCorreta sendo uma única letra string (ex.: "B").'
        : state.questionStyle === 'multipla'
          ? 'Todas as questões devem ser tipo="multipla" com exatamente 2 ou 3 letras corretas em respostaCorreta (array, ex.: ["A","C"]).'
          : 'Misture questões tipo="unica" e tipo="multipla".';

    const BATCH_SIZE = 8;
    const allDrafts: GeneratedQuestionDraft[] = [];
    const providersUsed = new Set<string>();
    const contextLen = state.resolvedContext.length;
    const totalBatches = Math.ceil(targetCount / BATCH_SIZE);

    try {
      for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
        const remaining = targetCount - allDrafts.length;
        if (remaining <= 0) break;
        const batchCount = Math.min(BATCH_SIZE, remaining);

        // Rotaciona a janela de contexto para cobrir toda a base quando o texto é grande
        const windowSize = 7000;
        let contextSlice = state.resolvedContext.slice(0, windowSize);
        if (contextLen > windowSize && totalBatches > 1) {
          const offset = Math.floor(((contextLen - windowSize) * batchIdx) / (totalBatches - 1));
          contextSlice = state.resolvedContext.slice(offset, offset + windowSize);
        }

        const alreadyCreatedSummary =
          allDrafts.length > 0
            ? `JÁ GERADAS (${allDrafts.length}) — NÃO REPITA ESSES TEMAS/PERGUNTAS:\n` +
              allDrafts
                .slice(-25)
                .map((d, i) => `${i + 1}. ${d.enunciado.slice(0, 120)}`)
                .join('\n')
            : '';

        const res = await invokeStructuredWithLangChain({
          schema: GeneratedBatchSchema,
          systemPrompt: [
            `Você cria questões de alto nível para "${state.track.title}".`,
            state.track.examRules ? `Regras da prova: ${state.track.examRules}` : '',
            styleRule,
            'Crie distratores plausíveis que testem compreensão real (evite alternativas óbvias ou absurdas).',
            'A explicação deve justificar por que o gabarito está certo e por que os distratores estão errados.',
          ]
            .filter(Boolean)
            .join('\n'),
          userPrompt: [
            `Gere exatamente ${batchCount} questões INÉDITAS (sub-lote ${batchIdx + 1}/${totalBatches}) sobre "${state.topicName}" (dificuldade: ${state.difficulty}).`,
            `MATRIZ DA PROVA:\n${state.blueprint}`,
            state.reviewFeedback ? `AJUSTE EXIGIDO NA REVISÃO:\n${state.reviewFeedback}` : '',
            alreadyCreatedSummary,
            `CONTEÚDO-FONTE:\n${contextSlice}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
          temperature: 0.35,
          maxTokens: 3500,
        });

        providersUsed.add(`${res.provider}:${res.modelName}`);
        for (const item of res.data.questions) {
          const alts = sanitizeAlternativas(item.alternativas);
          const tipo: QuestionType = item.tipo;
          const respostaCorreta =
            tipo === 'multipla'
              ? Array.isArray(item.respostaCorreta)
                ? item.respostaCorreta.map((s) => s.trim().toUpperCase())
                : [String(item.respostaCorreta).trim().toUpperCase()]
              : Array.isArray(item.respostaCorreta)
                ? String(item.respostaCorreta[0] ?? 'A').trim().toUpperCase()
                : String(item.respostaCorreta).trim().toUpperCase();

          allDrafts.push({
            enunciado: item.enunciado.trim(),
            tipo,
            alternativas: alts,
            respostaCorreta,
            explicacao: item.explicacao.trim(),
            topicId: state.topicId,
            dificuldade: state.difficulty,
          });
        }
      }

      const finalDrafts = allDrafts.slice(0, targetCount);
      const providerSummary = Array.from(providersUsed).join(' + ') || 'langchain';

      return {
        drafts: finalDrafts,
        providerUsed: providerSummary,
        revisionCount: state.revisionCount + 1,
        trace: [
          {
            node: 'generate_questions',
            status: state.revisionCount > 0 ? 'retried' : 'ok',
            durationMs: Date.now() - start,
            summary: `${finalDrafts.length} questão(ões) gerada(s) em ${totalBatches} sub-lote(s) via ${providerSummary}`,
          },
        ],
      };
    } catch (err) {
      if (allDrafts.length > 0) {
        const providerSummary = Array.from(providersUsed).join(' + ') || 'langchain';
        return {
          drafts: allDrafts.slice(0, targetCount),
          providerUsed: providerSummary,
          revisionCount: state.revisionCount + 1,
          trace: [
            {
              node: 'generate_questions',
              status: 'ok',
              durationMs: Date.now() - start,
              summary: `${allDrafts.length} questão(ões) gerada(s) parcialmente antes de limite do provedor`,
            },
          ],
        };
      }
      return {
        drafts: [],
        providerUsed: 'erro-geracao',
        revisionCount: state.revisionCount + 1,
        trace: [
          {
            node: 'generate_questions',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: 'Falha ao gerar questões estruturadas',
            details: err instanceof Error ? err.message : 'erro',
          },
        ],
      };
    }
  })
  .addNode('review_questions', async (state) => {
    const start = Date.now();
    if (state.drafts.length === 0) {
      return {
        reviewPassed: true,
        reviewFeedback: '',
        trace: [
          {
            node: 'review_questions',
            status: 'skipped',
            durationMs: Date.now() - start,
            summary: 'Sem rascunhos para revisar',
          },
        ],
      };
    }

    const issues: string[] = [];
    const validDrafts: GeneratedQuestionDraft[] = [];

    state.drafts.forEach((d, idx) => {
      const keys = Object.keys(d.alternativas);
      const ansList = Array.isArray(d.respostaCorreta)
        ? d.respostaCorreta
        : [d.respostaCorreta];

      const missingKeys = ansList.filter((k) => !keys.includes(k));
      if (keys.length < 4) {
        issues.push(`Q${idx + 1} tem menos de 4 alternativas.`);
      } else if (missingKeys.length > 0) {
        issues.push(`Q${idx + 1} referencia alternativa inexistente (${missingKeys.join(', ')}).`);
      } else if (d.tipo === 'multipla' && ansList.length < 2) {
        issues.push(`Q${idx + 1} é múltipla mas tem apenas 1 resposta.`);
      } else {
        validDrafts.push(d);
      }
    });

    const passed = issues.length === 0 || validDrafts.length > 0;
    return {
      drafts: validDrafts.length > 0 ? validDrafts : state.drafts,
      reviewPassed: passed,
      reviewFeedback: issues.join(' '),
      trace: [
        {
          node: 'review_questions',
          status: issues.length === 0 ? 'ok' : 'retried',
          durationMs: Date.now() - start,
          summary:
            issues.length === 0
              ? `${validDrafts.length} questão(ões) aprovada(s) na auditoria de coerência`
              : `Inconsistências: ${issues.join(' | ')}`,
        },
      ],
    };
  })
  .addEdge(START, 'load_context')
  .addEdge('load_context', 'extract_blueprint')
  .addEdge('extract_blueprint', 'generate_questions')
  .addEdge('generate_questions', 'review_questions')
  .addConditionalEdges('review_questions', (state) => {
    if (!state.reviewPassed && state.revisionCount < 2) {
      return 'regenerate';
    }
    return 'done';
  }, {
    regenerate: 'generate_questions',
    done: END,
  })
  .compile();

export async function runQuestionGeneratorGraph(params: {
  track: StudyTrack;
  topicId?: string | null;
  topicName?: string;
  sourceContent?: string;
  documentIds?: string[];
  count?: number;
  questionStyle?: 'unica' | 'multipla' | 'mista';
  difficulty?: 'basico' | 'intermediario' | 'avancado';
  supabase?: SupabaseClient | null;
  userId?: string | null;
}): Promise<QuestionGeneratorResult> {
  const startedAt = Date.now();
  const finalState = await generatorWorkflow.invoke({
    track: params.track,
    topicId: params.topicId ?? null,
    topicName: params.topicName ?? 'Geral',
    sourceContent: params.sourceContent ?? '',
    documentIds: params.documentIds ?? [],
    count: params.count ?? 3,
    questionStyle: params.questionStyle ?? 'unica',
    difficulty: params.difficulty ?? 'intermediario',
    supabase: params.supabase ?? null,
    userId: params.userId ?? null,
  });

  await recordGraphRun(params.supabase, params.userId, {
    trackId: params.track.id,
    graphName: 'question_generator_graph',
    threadId: `qgen-${params.track.id}-${Date.now()}`,
    inputSummary: `Gerar ${params.count ?? 3} questões (${params.topicName ?? 'Geral'}) em ${params.track.title}`,
    traceSteps: finalState.trace,
    providerUsed: finalState.providerUsed,
    status: finalState.drafts.length > 0 ? 'completed' : 'empty',
    durationMs: Date.now() - startedAt,
  });

  return {
    drafts: finalState.drafts,
    blueprint: finalState.blueprint,
    providerUsed: finalState.providerUsed,
    trace: finalState.trace,
  };
}
