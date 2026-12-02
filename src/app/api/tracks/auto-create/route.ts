import { NextRequest, NextResponse } from 'next/server';
import { extractText } from 'unpdf';
import { runTrackIngestionGraph } from '@/lib/ai/graphs/track-ingestion-graph';
import { cloudCreateTrack, cloudGetTrackById } from '@/lib/cloud-store';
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

function cleanTitleFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const contentType = request.headers.get('content-type') ?? '';
    let userTitle = '';
    const segments: string[] = [];
    const labels: string[] = [];
    let firstFileTitle = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      userTitle = String(formData.get('title') ?? '').trim();
      const rawText = String(formData.get('rawText') ?? '').trim();
      if (rawText) {
        segments.push(rawText);
        labels.push('Texto colado');
      }

      const files = formData.getAll('files');
      for (const item of files) {
        if (item instanceof File && item.size > 0) {
          if (!firstFileTitle) firstFileTitle = cleanTitleFromFilename(item.name);
          const extracted = (await extractTextFromUploadedFile(item)).trim();
          if (extracted) {
            segments.push(`# Arquivo: ${item.name}\n\n${extracted}`);
            labels.push(item.name);
          }
        }
      }
    } else {
      const body = (await request.json()) as { title?: string; rawText?: string };
      userTitle = (body.title ?? '').trim();
      if (body.rawText?.trim()) {
        segments.push(body.rawText.trim());
        labels.push('Conteúdo enviado');
      }
    }

    const consolidated = segments.join('\n\n---\n\n').trim();
    if (consolidated.length < 60) {
      return NextResponse.json(
        {
          error:
            'Envie pelo menos 1 arquivo (.pdf, .md, .txt) ou cole 60+ caracteres de conteúdo para criar a trilha.',
        },
        { status: 400 }
      );
    }

    const initialTitle = userTitle || firstFileTitle || 'Nova Trilha';

    const createdTrack = await cloudCreateTrack(supabase, user.id, {
      title: initialTitle,
      category: 'outro',
    });

    const result = await runTrackIngestionGraph({
      track: createdTrack,
      rawMaterial: consolidated,
      sourceLabel: labels.join(', ') || initialTitle,
      persistToStorage: true,
      supabase,
      userId: user.id,
    });

    const finalTrack = await cloudGetTrackById(supabase, createdTrack.id);

    return NextResponse.json({ track: finalTrack, result }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Erro ao criar trilha a partir do conteúdo.',
      },
      { status: 500 }
    );
  }
}
