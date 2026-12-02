import { NextRequest, NextResponse } from 'next/server';
import { processNextIngestionQueueStep } from '@/lib/ai/queue/ingestion-queue';
import { cloudGetTrackById } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string; jobId: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id: trackId, jobId } = await context.params;
    const track = await cloudGetTrackById(supabase, trackId);
    const stepResult = await processNextIngestionQueueStep(supabase, user.id, track, jobId);

    return NextResponse.json(stepResult);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Erro ao processar próximo capítulo da fila.',
      },
      { status: 500 }
    );
  }
}
