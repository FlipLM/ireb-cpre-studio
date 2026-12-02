import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runProfessorGraph } from '@/lib/ai/graphs/professor-graph';
import { cloudGetQuestionDetail, cloudGetTrackById } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  action: z.enum(['hint', 'ask']),
  hintLevel: z.number().int().min(1).max(3).optional().default(1),
  userQuestion: z.string().trim().min(1).max(800).optional(),
  alreadySubmitted: z.boolean().optional().default(false),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().max(8000),
      })
    )
    .max(10)
    .optional()
    .default([]),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ codigo: string }> }
) {
  try {
    const { codigo } = await context.params;
    const rawBody = await request.json();
    const parsed = requestSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Parâmetros inválidos para consultar o Mentor IA.' },
        { status: 400 }
      );
    }

    const { action, hintLevel, userQuestion, alreadySubmitted, history } = parsed.data;

    if (action === 'ask' && !userQuestion) {
      return NextResponse.json(
        { error: 'Digite uma pergunta para o Mentor da Trilha.' },
        { status: 400 }
      );
    }

    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const detail = await cloudGetQuestionDetail(supabase, decodeURIComponent(codigo));
    if (!detail) {
      return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 });
    }

    const { question } = detail;
    const track = await cloudGetTrackById(supabase, question.trackId ?? 'ireb-cpre-fl');

    const graphResult = await runProfessorGraph({
      question,
      track,
      action,
      hintLevel,
      userQuestion,
      alreadySubmitted,
      history,
      supabase,
      userId: user.id,
    });

    return NextResponse.json({
      reply: graphResult.reply,
      provider: graphResult.provider,
      model: graphResult.model,
      sources: graphResult.sources,
      trace: graphResult.trace,
      trackTitle: track.title,
      usedFallback: graphResult.usedFallback,
      needsApiKey: graphResult.needsApiKey,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Não foi possível consultar o Mentor IA agora.',
      },
      { status: 500 }
    );
  }
}
