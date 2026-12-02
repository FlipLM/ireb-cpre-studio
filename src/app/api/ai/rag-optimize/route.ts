import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runRagOptimizerGraph } from '@/lib/ai/graphs/rag-optimizer-graph';
import {
  cloudGetTrackById,
  cloudListQuestionsWithProgress,
  DEFAULT_RAG_CONFIG,
} from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';
import type { RagConfig, RagEvalRunRecord } from '@/types/domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const optimizeSchema = z.object({
  trackId: z.string().trim().min(1).default('ireb-cpre-fl'),
  sampleSize: z.number().int().min(3).max(8).optional().default(5),
  autoApply: z.boolean().optional().default(true),
});

const patchConfigSchema = z.object({
  trackId: z.string().trim().min(1),
  config: z.object({
    strategy: z.enum([
      'lexical_fts',
      'semantic_vector',
      'hybrid_rrf',
      'hyde_hybrid',
      'hybrid_wikilink_graph',
      'hybrid_rerank_pro',
    ]),
    topK: z.number().int().min(1).max(12),
    chunkSize: z.number().int().min(400).max(2400).default(1000),
    chunkOverlap: z.number().int().min(0).max(400).default(150),
    winnerScore: z.number().nullable().optional(),
  }),
});

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const trackId = searchParams.get('trackId') || 'ireb-cpre-fl';

    const [track, runsRes, chunksCountRes] = await Promise.all([
      cloudGetTrackById(supabase, trackId),
      supabase
        .from('rag_eval_runs')
        .select('*')
        .eq('track_id', trackId)
        .order('created_at', { ascending: false })
        .limit(15),
      supabase
        .from('knowledge_chunks')
        .select('id', { count: 'exact', head: true })
        .eq('track_id', trackId),
    ]);

    const runs: RagEvalRunRecord[] = (runsRes.data ?? []).map((r) => ({
      id: String(r.id),
      trackId: String(r.track_id),
      status: String(r.status),
      datasetSize: Number(r.dataset_size ?? 0),
      chunksIndexed: Number(r.chunks_indexed ?? 0),
      winnerStrategy: r.winner_strategy as RagEvalRunRecord['winnerStrategy'],
      winnerConfig: (r.winner_config as RagConfig) ?? DEFAULT_RAG_CONFIG,
      baselineScore: Number(r.baseline_score ?? 0),
      winnerScore: Number(r.winner_score ?? 0),
      gainPercent: Number(r.gain_percent ?? 0),
      candidatesMetrics: (r.candidates_metrics as RagEvalRunRecord['candidatesMetrics']) ?? [],
      perQuestionAudit: (r.per_question_audit as RagEvalRunRecord['perQuestionAudit']) ?? [],
      executiveReport: (r.executive_report as RagEvalRunRecord['executiveReport']) ?? {
        headline: '',
        winnerRationale: '',
        gainAnalysis: '',
        tradeoffs: '',
        recommendations: [],
      },
      appliedToTrack: Boolean(r.applied_to_track),
      durationMs: Number(r.duration_ms ?? 0),
      createdAt: String(r.created_at),
    }));

    return NextResponse.json({
      track,
      activeRagConfig: track.activeRagConfig ?? DEFAULT_RAG_CONFIG,
      chunksIndexed: Number(chunksCountRes.count ?? 0),
      runs,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao carregar dados do RAG Lab.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = optimizeSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Parâmetros inválidos.' }, { status: 400 });
    }

    const [track, questionsPool] = await Promise.all([
      cloudGetTrackById(supabase, parsed.data.trackId),
      cloudListQuestionsWithProgress(supabase, { trackId: parsed.data.trackId }),
    ]);

    const result = await runRagOptimizerGraph({
      track,
      questionsPool,
      sampleSize: parsed.data.sampleSize,
      autoApply: parsed.data.autoApply,
      supabase,
      userId: user.id,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Erro ao executar o Agente Otimizador RAG.',
      },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = patchConfigSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Configuração RAG inválida.' }, { status: 400 });
    }

    const nextConfig: RagConfig = {
      ...parsed.data.config,
      autoSelected: false,
      lastOptimizedAt: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('study_tracks')
      .update({
        active_rag_config: nextConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('id', parsed.data.trackId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ activeRagConfig: nextConfig });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao aplicar estratégia RAG.' },
      { status: 400 }
    );
  }
}
