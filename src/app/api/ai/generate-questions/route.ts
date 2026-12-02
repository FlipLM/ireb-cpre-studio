import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runQuestionGeneratorGraph } from '@/lib/ai/graphs/question-generator-graph';
import {
  cloudGetTrackById,
  cloudListTopicsForTrack,
  cloudTrackHasKnowledgeBase,
} from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const generateSchema = z.object({
  trackId: z.string().trim().min(1),
  topicId: z.string().nullable().optional(),
  topicName: z.string().trim().optional(),
  sourceContent: z.string().max(120000).optional().default(''),
  documentIds: z.array(z.string()).max(50).optional().default([]),
  count: z.number().int().min(1).max(50).optional().default(5),
  questionStyle: z.enum(['unica', 'multipla', 'mista']).optional().default('unica'),
  difficulty: z.enum(['basico', 'intermediario', 'avancado']).optional().default('intermediario'),
});

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = generateSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Parâmetros inválidos para gerar questões.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const baseCheck = await cloudTrackHasKnowledgeBase(supabase, user.id, parsed.data.trackId);
    if (!baseCheck.hasBase) {
      return NextResponse.json(
        {
          error:
            'Esta trilha ainda não possui uma base de conhecimento destrinchada no Segundo Cérebro. Adicione e destrinche o conteúdo da trilha antes de gerar questões.',
          code: 'KNOWLEDGE_BASE_REQUIRED',
        },
        { status: 422 }
      );
    }

    const [track, topics] = await Promise.all([
      cloudGetTrackById(supabase, parsed.data.trackId),
      cloudListTopicsForTrack(supabase, parsed.data.trackId),
    ]);

    const matchedTopic = parsed.data.topicId
      ? topics.find((t) => t.id === parsed.data.topicId)
      : undefined;

    const result = await runQuestionGeneratorGraph({
      track,
      topicId: parsed.data.topicId ?? null,
      topicName: parsed.data.topicName || matchedTopic?.name || track.title,
      sourceContent: parsed.data.sourceContent,
      documentIds: parsed.data.documentIds,
      count: parsed.data.count,
      questionStyle: parsed.data.questionStyle,
      difficulty: parsed.data.difficulty,
      supabase,
      userId: user.id,
    });

    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao gerar questões com LangGraph.' },
      { status: 500 }
    );
  }
}
