import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runObsidianDistillerGraph } from '@/lib/ai/graphs/obsidian-distiller-graph';
import { cloudGetQuestionDetail, cloudGetTrackById } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const distillSchema = z.object({
  trackId: z.string().trim().min(1).default('ireb-cpre-fl'),
  mode: z.enum(['from_question_error', 'from_raw_content']),
  questionCodigo: z.string().trim().optional(),
  topicId: z.string().nullable().optional(),
  preferredTitle: z.string().trim().max(100).optional(),
  rawContent: z.string().max(25000).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = distillSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Parâmetros inválidos para destilar nota.' }, { status: 400 });
    }

    let question = null;
    let resolvedTrackId = parsed.data.trackId;

    if (parsed.data.mode === 'from_question_error') {
      if (!parsed.data.questionCodigo) {
        return NextResponse.json(
          { error: 'Informe questionCodigo para destilar erro de questão.' },
          { status: 400 }
        );
      }
      const detail = await cloudGetQuestionDetail(supabase, parsed.data.questionCodigo);
      if (!detail) {
        return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 });
      }
      question = detail.question;
      resolvedTrackId = question.trackId ?? resolvedTrackId;
    } else if (!parsed.data.rawContent?.trim()) {
      return NextResponse.json(
        { error: 'Cole o conteúdo que deseja destilar para o Segundo Cérebro.' },
        { status: 400 }
      );
    }

    const track = await cloudGetTrackById(supabase, resolvedTrackId);
    const result = await runObsidianDistillerGraph({
      track,
      mode: parsed.data.mode,
      topicId: parsed.data.topicId ?? question?.progress.topicId ?? null,
      rawContent: parsed.data.rawContent ?? '',
      preferredTitle: parsed.data.preferredTitle,
      question,
      persistToStorage: true,
      supabase,
      userId: user.id,
    });

    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao destilar nota.' },
      { status: 500 }
    );
  }
}
