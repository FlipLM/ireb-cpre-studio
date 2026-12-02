import { NextRequest, NextResponse } from 'next/server';
import { extractText } from 'unpdf';
import {
  enqueueTrackIngestionJob,
  listTrackIngestionJobs,
} from '@/lib/ai/queue/ingestion-queue';
import { cloudGetTrackById } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function extractTextFromUploadedFile(file: File): Promise<string> {
  const nameLower = file.name.toLowerCase();
  if (nameLower.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    const result = await extractText(new Uint8Array(buffer), { mergePages: true });
    return Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text ?? '');
  }
  return await file.text();
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id: trackId } = await context.params;
    const jobs = await listTrackIngestionJobs(supabase, trackId);
    return NextResponse.json({ jobs });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao listar fila.' },
      { status: 500 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id: trackId } = await context.params;
    const track = await cloudGetTrackById(supabase, trackId);

    const contentType = request.headers.get('content-type') ?? '';
    const segments: string[] = [];
    const labels: string[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawText = String(formData.get('rawText') ?? '').trim();
      if (rawText) {
        segments.push(rawText);
        labels.push('Texto colado');
      }
      const files = formData.getAll('files');
      for (const item of files) {
        if (item instanceof File && item.size > 0) {
          const extracted = (await extractTextFromUploadedFile(item)).trim();
          if (extracted) {
            segments.push(`# Arquivo: ${item.name}\n\n${extracted}`);
            labels.push(item.name);
          }
        }
      }
    } else {
      const body = (await request.json()) as { rawText?: string; sourceLabel?: string };
      if (body.rawText?.trim()) {
        segments.push(body.rawText.trim());
        labels.push(body.sourceLabel?.trim() || 'Material');
      }
    }

    const consolidated = segments.join('\n\n---\n\n').trim();
    if (consolidated.length < 60) {
      return NextResponse.json(
        { error: 'Envie pelo menos 60 caracteres ou um arquivo válido para enfileirar.' },
        { status: 400 }
      );
    }

    const enqueued = await enqueueTrackIngestionJob(
      supabase,
      user.id,
      track,
      consolidated,
      labels.join(', ') || track.title
    );

    return NextResponse.json(enqueued, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao criar fila de ingestão.' },
      { status: 500 }
    );
  }
}
