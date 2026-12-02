import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { cloudCreateTrack, cloudListTracks } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createTrackSchema = z.object({
  title: z.string().trim().min(2).max(100),
  category: z.enum([
    'certificacao',
    'concurso',
    'tecnologia',
    'idioma',
    'academico',
    'outro',
  ]),
  description: z.string().max(600).optional().default(''),
  accentColor: z.string().max(24).optional().default('#0f766e'),
  icon: z.string().max(40).optional().default('Compass'),
  tutorPersona: z.string().max(1000).optional().default(''),
  examRules: z.string().max(1000).optional().default(''),
  topics: z.array(z.string().trim().min(1).max(80)).max(25).optional().default([]),
});

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const withStats = searchParams.get('withStats') !== 'false';
    const tracks = await cloudListTracks(supabase, { withStats });
    return NextResponse.json({ tracks });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao listar trilhas.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = createTrackSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dados inválidos para criar trilha.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const track = await cloudCreateTrack(supabase, user.id, parsed.data);
    return NextResponse.json({ track }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao criar trilha.' },
      { status: 400 }
    );
  }
}
