import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { cloudGetTrackById } from '@/lib/cloud-store';
import {
  computeMarkdownHash,
  extractWikilinks,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import {
  buildNoteRelativePath,
  isLocalVaultAvailable,
  writeNoteToLocalVault,
} from '@/lib/obsidian/vault-sync';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';
import type { KnowledgeDocType, KnowledgeDocument } from '@/types/domain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createDocSchema = z.object({
  trackId: z.string().trim().min(1).default('ireb-cpre-fl'),
  topicId: z.string().nullable().optional(),
  title: z.string().trim().min(2).max(120),
  docType: z
    .enum(['conceito', 'resumo', 'erro', 'syllabus', 'lei_norma', 'codigo', 'moc'])
    .default('conceito'),
  bodyMarkdown: z.string().min(1),
  tags: z.array(z.string().trim()).optional().default([]),
  wikilinks: z.array(z.string().trim()).optional().default([]),
  relativePath: z.string().trim().optional(),
});

function mapDocRow(row: Record<string, unknown>): KnowledgeDocument {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    trackId: String(row.track_id),
    topicId: row.topic_id ? String(row.topic_id) : null,
    title: String(row.title),
    relativePath: String(row.relative_path),
    docType: row.doc_type as KnowledgeDocType,
    contentMd: String(row.content_md),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    wikilinks: Array.isArray(row.wikilinks) ? row.wikilinks.map(String) : [],
    contentHash: String(row.content_hash),
    sourceOrigin: row.source_origin as KnowledgeDocument['sourceOrigin'],
    lastSyncedAt: String(row.last_synced_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const trackId = searchParams.get('trackId');
    const docType = searchParams.get('docType');
    const q = (searchParams.get('q') ?? '').trim().toLowerCase();

    let query = supabase
      .from('knowledge_documents')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(300);

    if (trackId && trackId !== 'all') {
      query = query.eq('track_id', trackId);
    }
    if (docType && docType !== 'all') {
      query = query.eq('doc_type', docType);
    }

    const { data, error } = await query;
    if (error) {
      return NextResponse.json({ documents: [], warning: error.message });
    }

    let documents = (data ?? []).map((r) => mapDocRow(r as Record<string, unknown>));
    if (q) {
      documents = documents.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.contentMd.toLowerCase().includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q))
      );
    }

    return NextResponse.json({ documents, total: documents.length });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao listar notas.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = createDocSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dados inválidos para nota.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const track = await cloudGetTrackById(supabase, parsed.data.trackId);
    const relativePath =
      parsed.data.relativePath ||
      buildNoteRelativePath({
        trackSlug: track.slug,
        docType: parsed.data.docType,
        title: parsed.data.title,
      });

    const contentMd = serializeMarkdownNote({
      title: parsed.data.title,
      trackId: track.id,
      topicId: parsed.data.topicId ?? null,
      docType: parsed.data.docType,
      tags: parsed.data.tags,
      wikilinks: parsed.data.wikilinks,
      body: parsed.data.bodyMarkdown,
    });

    let writtenToVault = false;
    const vaultStatus = isLocalVaultAvailable();
    if (vaultStatus.available) {
      try {
        writeNoteToLocalVault(relativePath, contentMd, vaultStatus.path);
        writtenToVault = true;
      } catch {
        writtenToVault = false;
      }
    }

    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('knowledge_documents')
      .upsert(
        {
          user_id: user.id,
          track_id: track.id,
          topic_id: parsed.data.topicId ?? null,
          title: parsed.data.title,
          relative_path: relativePath,
          doc_type: parsed.data.docType,
          content_md: contentMd,
          tags: parsed.data.tags.map((t) => t.toLowerCase()),
          wikilinks: extractWikilinks(contentMd),
          content_hash: computeMarkdownHash(contentMd),
          source_origin: 'app',
          last_synced_at: now,
          updated_at: now,
        },
        { onConflict: 'user_id,relative_path' }
      )
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Erro ao salvar documento no Segundo Cérebro.');
    }

    return NextResponse.json(
      {
        document: mapDocRow(data as Record<string, unknown>),
        writtenToVault,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao salvar nota.' },
      { status: 400 }
    );
  }
}
