import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  cloudCreateTrackQuestions,
  cloudDeleteTrackQuestion,
} from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const questionItemSchema = z.object({
  codigo: z.string().trim().max(48).optional(),
  enunciado: z.string().trim().min(5),
  tipo: z.enum(['unica', 'multipla']).default('unica'),
  alternativas: z.record(z.string(), z.string().min(1)),
  respostaCorreta: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  explicacao: z.string().optional().default(''),
  topicId: z.string().nullable().optional(),
  sourceOrigin: z
    .enum(['manual', 'import_json', 'ai_generated', 'obsidian'])
    .optional()
    .default('manual'),
  sourceDocId: z.string().nullable().optional(),
});

const batchSchema = z.object({
  questions: z.array(questionItemSchema).min(1).max(500),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id: trackId } = await context.params;
    const raw = await request.json();

    // Aceita { questions: [...] } ou um objeto único de questão
    const normalizedInput = Array.isArray(raw?.questions)
      ? raw
      : { questions: [raw] };

    const parsed = batchSchema.safeParse(normalizedInput);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Formato inválido de questão(ões).', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const created = await cloudCreateTrackQuestions(
      supabase,
      user.id,
      trackId,
      parsed.data.questions
    );
    return NextResponse.json({ created, count: created.length }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao salvar questões na trilha.' },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const codigo = searchParams.get('codigo');
    if (!codigo) {
      return NextResponse.json({ error: 'Informe ?codigo=...' }, { status: 400 });
    }

    await cloudDeleteTrackQuestion(supabase, codigo);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao excluir questão.' },
      { status: 400 }
    );
  }
}
