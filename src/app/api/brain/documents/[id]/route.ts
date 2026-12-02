import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  computeMarkdownHash,
  extractWikilinks,
  parseMarkdownNote,
} from '@/lib/obsidian/markdown';
import {
  isLocalVaultAvailable,
  resolveSafeVaultPath,
  writeNoteToLocalVault,
} from '@/lib/obsidian/vault-sync';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchDocSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  docType: z
    .enum(['conceito', 'resumo', 'erro', 'syllabus', 'lei_norma', 'codigo', 'moc'])
    .optional(),
  contentMd: z.string().min(1),
  tags: z.array(z.string().trim()).optional(),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { id } = await context.params;
    const { data, error } = await supabase
      .from('knowledge_documents')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data) {
      return NextResponse.json({ error: 'Nota não encontrada.' }, { status: 404 });
    }
    return NextResponse.json({ document: data });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao carregar nota.' },
      { status: 500 }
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
    const parsed = patchDocSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Payload inválido.' }, { status: 400 });
    }

    const { data: existing, error: getErr } = await supabase
      .from('knowledge_documents')
      .select('*')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (getErr || !existing) {
      return NextResponse.json({ error: 'Nota não encontrada.' }, { status: 404 });
    }

    const parsedNote = parseMarkdownNote(
      parsed.data.contentMd,
      parsed.data.title ?? String(existing.title),
      String(existing.relative_path)
    );

    const nextTitle = parsed.data.title ?? parsedNote.title;
    const nextDocType = parsed.data.docType ?? parsedNote.docType;
    const nextTags = parsed.data.tags
      ? parsed.data.tags.map((t) => t.toLowerCase())
      : parsedNote.tags;
    const nextLinks = extractWikilinks(parsed.data.contentMd);
    const nextHash = computeMarkdownHash(parsed.data.contentMd);
    const now = new Date().toISOString();

    let writtenToVault = false;
    const vaultStatus = isLocalVaultAvailable();
    if (vaultStatus.available) {
      try {
        writeNoteToLocalVault(String(existing.relative_path), parsed.data.contentMd, vaultStatus.path);
        writtenToVault = true;
      } catch {
        writtenToVault = false;
      }
    }

    const { data: updated, error: updErr } = await supabase
      .from('knowledge_documents')
      .update({
        title: nextTitle,
        doc_type: nextDocType,
        content_md: parsed.data.contentMd,
        tags: nextTags,
        wikilinks: nextLinks,
        content_hash: nextHash,
        source_origin: 'app',
        last_synced_at: now,
        updated_at: now,
      })
      .eq('id', id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (updErr || !updated) throw new Error(updErr?.message || 'Erro ao atualizar nota.');

    return NextResponse.json({
      document: {
        id: String(updated.id),
        userId: String(updated.user_id),
        trackId: String(updated.track_id),
        topicId: updated.topic_id ? String(updated.topic_id) : null,
        title: String(updated.title),
        relativePath: String(updated.relative_path),
        docType: updated.doc_type,
        contentMd: String(updated.content_md),
        tags: updated.tags ?? [],
        wikilinks: updated.wikilinks ?? [],
        contentHash: String(updated.content_hash),
        sourceOrigin: updated.source_origin,
        lastSyncedAt: String(updated.last_synced_at),
        createdAt: String(updated.created_at),
        updatedAt: String(updated.updated_at),
      },
      writtenToVault,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao atualizar nota.' },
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
    const { data: existing } = await supabase
      .from('knowledge_documents')
      .select('relative_path')
      .eq('id', id)
      .eq('user_id', user.id)
      .maybeSingle();

    const { error } = await supabase
      .from('knowledge_documents')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) throw new Error(error.message);

    if (existing?.relative_path) {
      const vaultStatus = isLocalVaultAvailable();
      if (vaultStatus.available) {
        try {
          const abs = resolveSafeVaultPath(String(existing.relative_path), vaultStatus.path);
          if (fs.existsSync(abs)) fs.unlinkSync(abs);
        } catch {
          // ignora se arquivo não existir localmente
        }
      }
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao excluir nota.' },
      { status: 400 }
    );
  }
}
