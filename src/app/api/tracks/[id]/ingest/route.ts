import { NextRequest, NextResponse } from 'next/server';
import { extractText } from 'unpdf';
import { runTrackIngestionGraph } from '@/lib/ai/graphs/track-ingestion-graph';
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
      const sourceLabel = String(formData.get('sourceLabel') ?? '').trim();
      if (rawText) {
        segments.push(rawText);
        labels.push(sourceLabel || 'Texto colado');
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
      const body = (await request.json()) as {
        rawText?: string;
        sourceLabel?: string;
      };
      if (body.rawText?.trim()) {
        segments.push(body.rawText.trim());
        labels.push(body.sourceLabel?.trim() || 'Conteúdo enviado');
      }
    }

    const consolidated = segments.join('\n\n---\n\n').trim();
    if (consolidated.length < 60) {
      return NextResponse.json(
        {
          error:
            'Envie pelo menos 60 caracteres de conteúdo (ou um arquivo .pdf/.md/.txt válido) para destrinchar a base da trilha.',
        },
        { status: 400 }
      );
    }

    const result = await runTrackIngestionGraph({
      track,
      rawMaterial: consolidated,
      sourceLabel: labels.join(', ') || 'Base inicial',
      persistToStorage: true,
      supabase,
      userId: user.id,
    });

    return NextResponse.json({ result }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao destrinchar a base de conteúdo da trilha.',
      },
      { status: 500 }
    );
  }
}
