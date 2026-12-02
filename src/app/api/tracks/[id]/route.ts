import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  cloudDeleteTrack,
  cloudGetTrackById,
  cloudListTopicsForTrack,
  cloudUpdateTrack,
} from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchTrackSchema = z.object({
  title: z.string().trim().min(2).max(100).optional(),
  category: z
    .enum(['certificacao', 'concurso', 'tecnologia', 'idioma', 'academico', 'outro'])
    .optional(),
  description: z.string().max(600).optional(),
  accentColor: z.string().max(24).optional(),
  icon: z.string().max(40).optional(),
  tutorPersona: z.string().max(1000).optional(),
  examRules: z.string().max(1000).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id } = await context.params;
    const [track, topics] = await Promise.all([
      cloudGetTrackById(supabase, id),
      cloudListTopicsForTrack(supabase, id),
    ]);
    return NextResponse.json({ track, topics });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao carregar trilha.' },
      { status: 404 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id } = await context.params;
    const raw = await request.json();
    const parsed = patchTrackSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
    }
    const track = await cloudUpdateTrack(supabase, id, parsed.data);
    return NextResponse.json({ track });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao atualizar trilha.' },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id } = await context.params;
    await cloudDeleteTrack(supabase, id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao remover trilha.' },
      { status: 400 }
    );
  }
}
