import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  invokeStructuredWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import {
  extractCleanQueryTerms,
  preloadTrackCandidates,
  retrieveWithStrategy,
  stemPtToken,
} from '@/lib/ai/langchain/retriever';
import { ensureTrackChunksIndexed } from '@/lib/ai/queue/ingestion-queue';
import { recordGraphRun } from '@/lib/ai/graphs/trace-store';
import { loadLocalKnowledgeBase } from '@/lib/ireb-knowledge';
import { normalizeAnswerSet } from '@/lib/evaluation';
import type {
  GraphTraceStep,
  QuestionWithProgress,
  RagCandidateMetric,
  RagConfig,
  RagEvalRunRecord,
  RagExecutiveReport,
  RagQuestionAuditItem,
  RagStrategy,
  StudyTrack,
} from '@/types/domain';

interface GoldenItem {
  codigo: string;
  question: string;
  expectedAnswer: string;
  expectedTerms: string[];
  topicName: string;
}

interface CandidateDefinition {
  strategy: RagStrategy;
  label: string;
  description: string;
  topK: number;
}

const CANDIDATES: CandidateDefinition[] = [
  {
    strategy: 'lexical_fts',
    label: 'Busca Lexical (FTS Baseline)',
    description: 'Busca clássica por palavras-chave exatas nos títulos, tags e corpo.',
    topK: 3,
  },
  {
    strategy: 'semantic_vector',
    label: 'Busca Semântica (pgvector 768d)',
    description: 'Busca por similaridade vetorial de significado (mesmo com sinônimos).',
    topK: 4,
  },
  {
    strategy: 'hybrid_rrf',
    label: 'Busca Híbrida (RRF)',
    description: 'Fusão Reciprocal Rank (Lexical + Vetorial) equilibrando precisão e contexto.',
    topK: 5,
  },
  {
    strategy: 'hyde_hybrid',
    label: 'HyDE + Híbrida (RRF)',
    description: 'LLM formula resposta hipotética antes de buscar, elevando recall em perguntas conceituais.',
    topK: 5,
  },
  {
    strategy: 'hybrid_wikilink_graph',
    label: 'Híbrida + Grafo Obsidian',
    description: 'Busca Híbrida RRF expandindo 1 salto pelas conexões [[wikilinks]] do Segundo Cérebro.',
    topK: 6,
  },
  {
    strategy: 'hybrid_rerank_pro',
    label: 'Híbrida Pro + Reranker 2 Estágios',
    description: 'BM25 + pgvector (Top-16) → Reranker de precisão + Deduplicação + Grafo Obsidian.',
    topK: 5,
  },
];

const JudgeBatchSchema = z.object({
  evaluations: z
    .array(
      z.object({
        strategy: z.enum([
          'lexical_fts',
          'semantic_vector',
          'hybrid_rrf',
          'hyde_hybrid',
          'hybrid_wikilink_graph',
          'hybrid_rerank_pro',
        ]),
        contextRelevanceScore: z.number().min(0).max(10),
        faithfulnessScore: z.number().min(0).max(10),
        judgeNotes: z.string().min(10).max(320),
      })
    )
    .min(1),
});

const ExecutiveReportSchema = z.object({
  headline: z.string().min(10).max(180),
  winnerRationale: z.string().min(20).max(700),
  gainAnalysis: z.string().min(20).max(700),
  tradeoffs: z.string().min(20).max(700),
  recommendations: z.array(z.string().min(8)).min(2).max(5),
});

export interface RagOptimizerGraphResult {
  run: RagEvalRunRecord;
  activeRagConfig: RagConfig;
  trace: GraphTraceStep[];
}

const OptimizerState = Annotation.Root({
  track: Annotation<StudyTrack>(),
  questionsPool: Annotation<QuestionWithProgress[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  sampleSize: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 5,
  }),
  autoApply: Annotation<boolean>({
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
  chunksIndexed: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0,
  }),
  goldenDataset: Annotation<GoldenItem[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  candidatesMetrics: Annotation<RagCandidateMetric[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  perQuestionAudit: Annotation<RagQuestionAuditItem[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  winnerMetric: Annotation<RagCandidateMetric | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  baselineScore: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0,
  }),
  gainPercent: Annotation<number>({
    reducer: (_, b) => b,
    default: () => 0,
  }),
  appliedConfig: Annotation<RagConfig | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  executiveReport: Annotation<RagExecutiveReport | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  savedRunId: Annotation<string>({
    reducer: (_, b) => b,
    default: () => `eval-${Date.now()}`,
  }),
  providerUsed: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'auto-rag-local',
  }),
  trace: Annotation<GraphTraceStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

function normalizeTokens(text: string): string[] {
  return extractCleanQueryTerms(text)
    .filter((w) => w.length >= 4 || w === 'er' || w === 'eu' || w === 'po')
    .slice(0, 14);
}

function computeDocRelevanceScore(docText: string, expectedTerms: string[]): number {
  if (expectedTerms.length === 0) return 0;
  const norm = docText
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ');
  const docStems = new Set(
    norm
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .map(stemPtToken)
  );
  let hits = 0;
  for (const term of expectedTerms) {
    const termStem = stemPtToken(term);
    if (norm.includes(term) || docStems.has(termStem)) hits += 1;
  }
  return hits / expectedTerms.length;
}

const optimizerWorkflow = new StateGraph(OptimizerState)
  .addNode('index_and_prepare_corpus', async (state) => {
    const start = Date.now();
    let count = await ensureTrackChunksIndexed(state.supabase, state.userId, state.track);
    if (count === 0 && state.track.id === 'ireb-cpre-fl') {
      count = loadLocalKnowledgeBase().length;
    }

    return {
      chunksIndexed: count,
      trace: [
        {
          node: 'index_and_prepare_corpus',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `${count} chunk(s)/unidade(s) prontos para benchmark em ${state.track.title}`,
        },
      ],
    };
  })
  .addNode('build_golden_dataset', async (state) => {
    const start = Date.now();
    const targetSize = Math.max(3, Math.min(8, state.sampleSize));
    const dataset: GoldenItem[] = [];

    // 1. Prioriza questões reais da trilha com gabarito e explicação
    const byTopicSeen = new Set<string>();
    const sortedQuestions = [...state.questionsPool].sort(
      (a, b) => (b.explicacao?.length ?? 0) - (a.explicacao?.length ?? 0)
    );

    // Primeira passada: 1 questão por tópico para diversidade
    for (const q of sortedQuestions) {
      if (dataset.length >= targetSize) break;
      const topicKey = q.progress.topicName ?? 'Geral';
      if (byTopicSeen.has(topicKey)) continue;
      byTopicSeen.add(topicKey);

      const correctKeys = normalizeAnswerSet(q.resposta_correta);
      const correctTexts = correctKeys
        .map((k) => q.alternativas[k] ?? '')
        .filter(Boolean)
        .join(' ');
      const expected = `${correctTexts} ${q.explicacao}`.trim();

      dataset.push({
        codigo: q.codigo,
        question: `${q.enunciado} ${Object.values(q.alternativas).join(' ')}`,
        expectedAnswer: expected || q.enunciado,
        expectedTerms: normalizeTokens(`${q.progress.topicName ?? ''} ${expected}`),
        topicName: topicKey,
      });
    }

    // Segunda passada: completa se ainda faltam itens
    for (const q of sortedQuestions) {
      if (dataset.length >= targetSize) break;
      if (dataset.some((d) => d.codigo === q.codigo)) continue;
      const correctKeys = normalizeAnswerSet(q.resposta_correta);
      const correctTexts = correctKeys
        .map((k) => q.alternativas[k] ?? '')
        .filter(Boolean)
        .join(' ');
      const expected = `${correctTexts} ${q.explicacao}`.trim();

      dataset.push({
        codigo: q.codigo,
        question: `${q.enunciado} ${Object.values(q.alternativas).join(' ')}`,
        expectedAnswer: expected || q.enunciado,
        expectedTerms: normalizeTokens(`${q.progress.topicName ?? ''} ${expected}`),
        topicName: q.progress.topicName ?? state.track.title,
      });
    }

    // 2. Se a trilha ainda não tem questões suficientes, usa notas/chunks da trilha como Golden Dataset sintético
    if (dataset.length < 3 && state.supabase && state.userId) {
      const { data: docs } = await state.supabase
        .from('knowledge_documents')
        .select('title, content_md')
        .eq('user_id', state.userId)
        .eq('track_id', state.track.id)
        .neq('doc_type', 'moc')
        .limit(5);

      for (const [idx, d] of (docs ?? []).entries()) {
        if (dataset.length >= targetSize) break;
        const title = String(d.title);
        const body = String(d.content_md).slice(0, 600);
        dataset.push({
          codigo: `SYN-${idx + 1}`,
          question: `Explique os conceitos centrais e regras de prova sobre ${title}`,
          expectedAnswer: body,
          expectedTerms: normalizeTokens(`${title} ${body}`),
          topicName: title,
        });
      }
    }

    if (dataset.length === 0) {
      const ireb = loadLocalKnowledgeBase().slice(0, targetSize);
      ireb.forEach((chunk, idx) => {
        dataset.push({
          codigo: `BASE-${idx + 1}`,
          question: `O que define ${chunk.title} (${chunk.eu})?`,
          expectedAnswer: chunk.content,
          expectedTerms: normalizeTokens(`${chunk.title} ${chunk.keywords.join(' ')}`),
          topicName: chunk.eu,
        });
      });
    }

    return {
      goldenDataset: dataset,
      trace: [
        {
          node: 'build_golden_dataset',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `Golden Dataset montado com ${dataset.length} caso(s) de teste`,
        },
      ],
    };
  })
  .addNode('run_strategy_benchmark', async (state) => {
    const start = Date.now();
    const dataset = state.goldenDataset;
    const preloadedCandidates = await preloadTrackCandidates({
      supabase: state.supabase,
      userId: state.userId,
      trackId: state.track.id,
      queryHint: dataset[0]?.question,
    });

    type RawRun = {
      def: CandidateDefinition;
      hits: boolean[];
      mrrs: number[];
      coverages: number[];
      latencies: number[];
      perQuestionDocs: Array<Array<{ title: string; preview: string; score: number }>>;
    };

    const rawRuns: RawRun[] = [];

    for (const def of CANDIDATES) {
      const hits: boolean[] = [];
      const mrrs: number[] = [];
      const coverages: number[] = [];
      const latencies: number[] = [];
      const perQuestionDocs: Array<Array<{ title: string; preview: string; score: number }>> = [];

      // Para manter o benchmark ágil, HyDE remoto roda na primeira metade quando LLM configurado (demais usam expansão local)
      for (let qIdx = 0; qIdx < dataset.length; qIdx++) {
        const item = dataset[qIdx];
        const res = await retrieveWithStrategy({
          supabase: state.supabase,
          userId: state.userId,
          trackId: state.track.id,
          query: item.question,
          strategy: def.strategy,
          topK: def.topK,
          allowRemoteHyde: def.strategy === 'hyde_hybrid' && qIdx < 2,
          allowRemoteEmbeddings: false,
          preloadedCandidates,
        });

        latencies.push(res.latencyMs);

        let firstRelevantRank = 0;
        let bestCoverage = 0;
        const docSummaries: Array<{ title: string; preview: string; score: number }> = [];

        res.docs.forEach((doc, rankIdx) => {
          const fullText = `${String(doc.metadata?.title ?? '')} ${doc.pageContent}`;
          const cov = computeDocRelevanceScore(fullText, item.expectedTerms);
          if (cov > bestCoverage) bestCoverage = cov;
          if (firstRelevantRank === 0 && cov >= 0.25) {
            firstRelevantRank = rankIdx + 1;
          }
          if (rankIdx < 3) {
            docSummaries.push({
              title: String(doc.metadata?.title ?? 'Trecho'),
              preview: doc.pageContent.replace(/\s+/g, ' ').slice(0, 140),
              score: Number((cov * 10).toFixed(1)),
            });
          }
        });

        // Cobertura combinada no Top-K inteiro
        const combinedText = res.docs
          .map((d) => `${String(d.metadata?.title ?? '')} ${d.pageContent}`)
          .join(' ');
        const combinedCov = computeDocRelevanceScore(combinedText, item.expectedTerms);

        hits.push(firstRelevantRank > 0 || combinedCov >= 0.3);
        mrrs.push(firstRelevantRank > 0 ? 1 / firstRelevantRank : combinedCov >= 0.3 ? 0.35 : 0);
        coverages.push(Number((Math.max(bestCoverage, combinedCov) * 10).toFixed(2)));
        perQuestionDocs.push(docSummaries);
      }

      rawRuns.push({
        def,
        hits,
        mrrs,
        coverages,
        latencies,
        perQuestionDocs,
      });
    }

    // LLM-as-a-Judge consolidado (1 chamada única avaliando todas as 6 estratégias)
    const judgeMap = new Map<
      RagStrategy,
      { contextRelevanceScore: number; faithfulnessScore: number; judgeNotes: string }
    >();
    let judgeProvider = 'heuristic-judge-local';

    if (isAnyLangChainProviderConfigured() && dataset.length > 0) {
      try {
        const evidenceSummary = rawRuns.map((r) => {
          const avgHit =
            (r.hits.filter(Boolean).length / Math.max(1, r.hits.length)) * 100;
          const avgMrr =
            r.mrrs.reduce((a, b) => a + b, 0) / Math.max(1, r.mrrs.length);
          const avgCov =
            r.coverages.reduce((a, b) => a + b, 0) / Math.max(1, r.coverages.length);
          const avgLat =
            r.latencies.reduce((a, b) => a + b, 0) / Math.max(1, r.latencies.length);
          const sampleQuestionsEvidence = dataset.slice(0, 3).map((qItem, idx) => ({
            codigo: qItem.codigo,
            hit: Boolean(r.hits[idx]),
            topRetrieved: (r.perQuestionDocs[idx] ?? [])
              .slice(0, 2)
              .map((s) => `${s.title} (cov ${s.score}/10)`),
          }));
          return {
            strategy: r.def.strategy,
            topK: r.def.topK,
            hitRatePercent: Number(avgHit.toFixed(1)),
            mrr: Number(avgMrr.toFixed(3)),
            avgTermCoverageOutOf10: Number(avgCov.toFixed(2)),
            avgLatencyMs: Math.round(avgLat),
            sampleQuestionsEvidence,
          };
        });

        const judgeRes = await invokeStructuredWithLangChain({
          schema: JudgeBatchSchema,
          systemPrompt: [
            'Você é um Juiz Especialista em Avaliação de Sistemas RAG (LLM-as-a-Judge).',
            'Avalie TODAS as 6 estratégias com notas fiéis às evidências reais (0 a 10) para contextRelevanceScore e faithfulnessScore com base no hitRatePercent, mrr, avgTermCoverageOutOf10 e trechos recuperados.',
            'Escreva judgeNotes objetivo em português explicando o desempenho real de cada estratégia.',
          ].join('\n'),
          userPrompt: [
            `TRILHA: ${state.track.title}`,
            `AMOSTRAS: ${dataset.slice(0, 3).map((d) => `[${d.codigo}] ${d.question.slice(0, 120)}`).join(' | ')}`,
            `EVIDÊNCIAS DO BENCHMARK:\n${JSON.stringify(evidenceSummary, null, 2)}`,
          ].join('\n\n'),
          temperature: 0.2,
          maxTokens: 2000,
        });

        judgeProvider = `${judgeRes.provider}:${judgeRes.modelName}`;
        for (const ev of judgeRes.data.evaluations) {
          judgeMap.set(ev.strategy, {
            contextRelevanceScore: ev.contextRelevanceScore,
            faithfulnessScore: ev.faithfulnessScore,
            judgeNotes: ev.judgeNotes,
          });
        }
      } catch {
        // segue com avaliação determinística objetiva
      }
    }

    const maxLat = Math.max(
      50,
      ...rawRuns.map((r) => r.latencies.reduce((a, b) => a + b, 0) / Math.max(1, r.latencies.length))
    );

    const metrics: RagCandidateMetric[] = rawRuns.map((r) => {
      const hitRatePercent = Number(
        ((r.hits.filter(Boolean).length / Math.max(1, r.hits.length)) * 100).toFixed(1)
      );
      const mrr = Number(
        (r.mrrs.reduce((a, b) => a + b, 0) / Math.max(1, r.mrrs.length)).toFixed(3)
      );
      const termCoverageScore = Number(
        (r.coverages.reduce((a, b) => a + b, 0) / Math.max(1, r.coverages.length)).toFixed(2)
      );
      const avgLatencyMs = Math.max(
        1,
        Math.round(r.latencies.reduce((a, b) => a + b, 0) / Math.max(1, r.latencies.length))
      );
      const speedScore = Number(
        Math.max(20, Math.min(100, 100 - (avgLatencyMs / (maxLat * 1.25)) * 65)).toFixed(1)
      );

      const judged = judgeMap.get(r.def.strategy);
      const contextRelevanceScore = Number(
        (
          judged?.contextRelevanceScore ??
          Math.min(10, Math.max(2, termCoverageScore * 0.7 + (hitRatePercent / 100) * 3))
        ).toFixed(2)
      );
      const faithfulnessScore = Number(
        (
          judged?.faithfulnessScore ??
          Math.min(10, Math.max(3, contextRelevanceScore * 0.85 + mrr * 1.5))
        ).toFixed(2)
      );

      const compositeScore = Number(
        (
          hitRatePercent * 0.3 +
          mrr * 100 * 0.2 +
          contextRelevanceScore * 10 * 0.25 +
          faithfulnessScore * 10 * 0.15 +
          speedScore * 0.1
        ).toFixed(1)
      );

      return {
        strategy: r.def.strategy,
        label: r.def.label,
        description: r.def.description,
        topK: r.def.topK,
        hitRatePercent,
        mrr,
        termCoverageScore,
        contextRelevanceScore,
        faithfulnessScore,
        avgLatencyMs,
        speedScore,
        compositeScore,
        judgeNotes:
          judged?.judgeNotes ??
          `Acertou ${r.hits.filter(Boolean).length}/${r.hits.length} casos com MRR ${mrr} e latência média de ${avgLatencyMs}ms.`,
      };
    });

    // Monta auditoria por pergunta comparando baseline vs melhor candidato
    const sortedPreview = [...metrics].sort((a, b) => b.compositeScore - a.compositeScore);
    const bestStrategy = sortedPreview[0]?.strategy ?? 'hybrid_rrf';
    const baseRun = rawRuns.find((r) => r.def.strategy === 'lexical_fts') ?? rawRuns[0];
    const winRun = rawRuns.find((r) => r.def.strategy === bestStrategy) ?? rawRuns[0];

    const perQuestionAudit: RagQuestionAuditItem[] = dataset.map((item, idx) => ({
      codigo: item.codigo,
      question: item.question.slice(0, 180),
      topicName: item.topicName,
      baselineHit: Boolean(baseRun?.hits[idx]),
      winnerHit: Boolean(winRun?.hits[idx]),
      baselineTopChunks: baseRun?.perQuestionDocs[idx] ?? [],
      winnerTopChunks: winRun?.perQuestionDocs[idx] ?? [],
    }));

    return {
      candidatesMetrics: metrics,
      perQuestionAudit,
      providerUsed: judgeProvider,
      trace: [
        {
          node: 'run_strategy_benchmark',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `6 estratégias avaliadas em ${dataset.length} perguntas (Juiz: ${judgeProvider})`,
        },
      ],
    };
  })
  .addNode('select_winner_and_apply', async (state) => {
    const start = Date.now();
    const sorted = [...state.candidatesMetrics].sort((a, b) => {
      if (b.compositeScore !== a.compositeScore) return b.compositeScore - a.compositeScore;
      if (b.hitRatePercent !== a.hitRatePercent) return b.hitRatePercent - a.hitRatePercent;
      return a.avgLatencyMs - b.avgLatencyMs;
    });

    const winner = sorted[0];
    const baseline =
      state.candidatesMetrics.find((m) => m.strategy === 'lexical_fts') ?? sorted[sorted.length - 1];

    const baselineScore = baseline?.compositeScore ?? 0;
    const winnerScore = winner?.compositeScore ?? 0;
    const gainPercent =
      baselineScore > 0
        ? Number((((winnerScore - baselineScore) / baselineScore) * 100).toFixed(1))
        : 0;

    const appliedConfig: RagConfig = {
      strategy: winner?.strategy ?? 'hybrid_rrf',
      topK: winner?.topK ?? 5,
      chunkSize: state.track.activeRagConfig?.chunkSize ?? 1000,
      chunkOverlap: state.track.activeRagConfig?.chunkOverlap ?? 150,
      autoSelected: true,
      lastOptimizedAt: new Date().toISOString(),
      winnerScore,
    };

    if (state.autoApply && state.supabase) {
      try {
        await state.supabase
          .from('study_tracks')
          .update({ active_rag_config: appliedConfig, updated_at: new Date().toISOString() })
          .eq('id', state.track.id);
      } catch {
        // segue mesmo se builtin read-only
      }
    }

    return {
      winnerMetric: winner ?? null,
      baselineScore,
      gainPercent,
      appliedConfig,
      trace: [
        {
          node: 'select_winner_and_apply',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `Campeã: ${winner?.label ?? 'hybrid_rrf'} (Score ${winnerScore}/100 • Ganho ${gainPercent >= 0 ? '+' : ''}${gainPercent}% vs baseline)`,
        },
      ],
    };
  })
  .addNode('compose_bi_report', async (state) => {
    const start = Date.now();
    const winner = state.winnerMetric ?? state.candidatesMetrics[0];
    const baseline =
      state.candidatesMetrics.find((m) => m.strategy === 'lexical_fts') ?? winner;

    let report: RagExecutiveReport = {
      headline: `${winner.label} venceu com Score ${winner.compositeScore}/100 (${state.gainPercent >= 0 ? '+' : ''}${state.gainPercent}% sobre a busca simples)`,
      winnerRationale: `Na bateria com ${state.goldenDataset.length} perguntas da trilha ${state.track.title}, a estratégia ${winner.label} atingiu ${winner.hitRatePercent}% de Hit Rate@K (contra ${baseline.hitRatePercent}% do baseline lexical) e MRR ${winner.mrr}, recuperando os trechos certos nas primeiras posições.`,
      gainAnalysis: `Com esta configuração aplicada automaticamente ao Tutor, Mentor e Gerador de Questões, a relevância de contexto subiu para ${winner.contextRelevanceScore}/10 e a fidelidade para ${winner.faithfulnessScore}/10, reduzindo alucinações e trazendo citações mais exatas.`,
      tradeoffs: `A latência média da campeã foi ${winner.avgLatencyMs}ms (baseline: ${baseline.avgLatencyMs}ms). Estratégias com chamada extra de LLM como HyDE costumam acrescentar latência sem necessariamente superar a fusão híbrida quando os termos da base estão bem indexados.`,
      recommendations: [
        'Mantenha o chunking em 1.000 caracteres com overlap de 150 para preservar definições completas.',
        'Conecte novas notas no Obsidian com [[wikilinks]] para potencializar ainda mais a expansão em grafo.',
        'Rode uma nova otimização após importar novas apostilas extensas na trilha.',
      ],
    };

    if (isAnyLangChainProviderConfigured()) {
      try {
        const res = await invokeStructuredWithLangChain({
          schema: ExecutiveReportSchema,
          systemPrompt: [
            'Você é um Consultor Sênior de BI e Arquitetura RAG explicando resultados para um estudante sem jargão complicado.',
            'Baseie-se EXCLUSIVAMENTE nos números reais abaixo (nunca invente porcentagens).',
            'Responda em português do Brasil claro, executivo e direto.',
          ].join('\n'),
          userPrompt: [
            `TRILHA: ${state.track.title}`,
            `CHUNKS INDEXADOS: ${state.chunksIndexed}`,
            `CAMPEÃ: ${winner.label} (Score ${winner.compositeScore}, Hit ${winner.hitRatePercent}%, MRR ${winner.mrr}, Rel ${winner.contextRelevanceScore}/10, Latência ${winner.avgLatencyMs}ms)`,
            `BASELINE LEXICAL: Score ${baseline.compositeScore}, Hit ${baseline.hitRatePercent}%, MRR ${baseline.mrr}, Latência ${baseline.avgLatencyMs}ms`,
            `GANHO RELATIVO: ${state.gainPercent}%`,
            `TODAS AS 6 ESTRATÉGIAS:\n${JSON.stringify(
              state.candidatesMetrics.map((m) => ({
                label: m.label,
                score: m.compositeScore,
                hitRate: m.hitRatePercent,
                mrr: m.mrr,
                relevance: m.contextRelevanceScore,
                faithfulness: m.faithfulnessScore,
                latencyMs: m.avgLatencyMs,
              })),
              null,
              2
            )}`,
          ].join('\n\n'),
          temperature: 0.3,
          maxTokens: 1500,
        });
        report = res.data;
      } catch {
        // mantém relatório determinístico rico
      }
    }

    let savedRunId = `eval-${Date.now()}`;
    if (state.supabase && state.userId) {
      try {
        const { data } = await state.supabase
          .from('rag_eval_runs')
          .insert({
            user_id: state.userId,
            track_id: state.track.id,
            status: 'completed',
            dataset_size: state.goldenDataset.length,
            chunks_indexed: state.chunksIndexed,
            winner_strategy: winner.strategy,
            winner_config: state.appliedConfig,
            baseline_score: state.baselineScore,
            winner_score: winner.compositeScore,
            gain_percent: state.gainPercent,
            candidates_metrics: state.candidatesMetrics,
            per_question_audit: state.perQuestionAudit,
            executive_report: report,
            applied_to_track: state.autoApply,
            duration_ms: Date.now() - start,
          })
          .select('id')
          .single();
        if (data?.id) savedRunId = String(data.id);
      } catch {
        // segue
      }
    }

    return {
      executiveReport: report,
      savedRunId,
      trace: [
        {
          node: 'compose_bi_report',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: 'Relatório Executivo BI gerado e salvo em rag_eval_runs',
        },
      ],
    };
  })
  .addEdge(START, 'index_and_prepare_corpus')
  .addEdge('index_and_prepare_corpus', 'build_golden_dataset')
  .addEdge('build_golden_dataset', 'run_strategy_benchmark')
  .addEdge('run_strategy_benchmark', 'select_winner_and_apply')
  .addEdge('select_winner_and_apply', 'compose_bi_report')
  .addEdge('compose_bi_report', END)
  .compile();

export async function runRagOptimizerGraph(params: {
  track: StudyTrack;
  questionsPool?: QuestionWithProgress[];
  sampleSize?: number;
  autoApply?: boolean;
  supabase?: SupabaseClient | null;
  userId?: string | null;
}): Promise<RagOptimizerGraphResult> {
  const startedAt = Date.now();
  const finalState = await optimizerWorkflow.invoke({
    track: params.track,
    questionsPool: params.questionsPool ?? [],
    sampleSize: params.sampleSize ?? 5,
    autoApply: params.autoApply !== false,
    supabase: params.supabase ?? null,
    userId: params.userId ?? null,
  });

  const totalDuration = Date.now() - startedAt;
  const winner = finalState.winnerMetric ?? finalState.candidatesMetrics[0];
  const activeRagConfig: RagConfig = finalState.appliedConfig ?? {
    strategy: winner?.strategy ?? 'hybrid_rrf',
    topK: winner?.topK ?? 5,
    chunkSize: 1000,
    chunkOverlap: 150,
    autoSelected: params.autoApply !== false,
    lastOptimizedAt: new Date().toISOString(),
    winnerScore: winner?.compositeScore ?? null,
  };

  const run: RagEvalRunRecord = {
    id: finalState.savedRunId,
    trackId: params.track.id,
    status: 'completed',
    datasetSize: finalState.goldenDataset.length,
    chunksIndexed: finalState.chunksIndexed,
    winnerStrategy: activeRagConfig.strategy,
    winnerConfig: activeRagConfig,
    baselineScore: finalState.baselineScore,
    winnerScore: winner?.compositeScore ?? 0,
    gainPercent: finalState.gainPercent,
    candidatesMetrics: finalState.candidatesMetrics,
    perQuestionAudit: finalState.perQuestionAudit,
    executiveReport: finalState.executiveReport ?? {
      headline: 'Otimização concluída',
      winnerRationale: '',
      gainAnalysis: '',
      tradeoffs: '',
      recommendations: [],
    },
    appliedToTrack: params.autoApply !== false,
    durationMs: totalDuration,
    createdAt: new Date().toISOString(),
  };

  await recordGraphRun(params.supabase, params.userId, {
    trackId: params.track.id,
    graphName: 'rag_optimizer_graph',
    threadId: `rag-opt-${params.track.id}-${Date.now()}`,
    inputSummary: `Auto-RAG BI em ${params.track.title}: campeã ${activeRagConfig.strategy} (${run.gainPercent >= 0 ? '+' : ''}${run.gainPercent}%)`,
    traceSteps: finalState.trace,
    providerUsed: finalState.providerUsed,
    status: 'completed',
    durationMs: totalDuration,
  });

  return {
    run,
    activeRagConfig,
    trace: finalState.trace,
  };
}
