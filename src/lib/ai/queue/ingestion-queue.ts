import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { splitIntoChapters, splitIntoRagChunks } from '@/lib/ai/langchain/chunker';
import { embedTextsBatch, toPgVectorLiteral } from '@/lib/ai/langchain/embeddings';
import {
  invokeStructuredWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import { loadLocalKnowledgeBase } from '@/lib/ireb-knowledge';
import { sanitizeSegmentFallback } from '@/lib/obsidian/helpers';
import {
  computeMarkdownHash,
  extractWikilinks,
  parseMarkdownNote,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import {
  buildNoteRelativePath,
  isLocalVaultAvailable,
  writeNoteToLocalVault,
} from '@/lib/obsidian/vault-sync';
import type {
  IngestionJob,
  IngestionJobItem,
  KnowledgeDocType,
  StudyTrack,
} from '@/types/domain';

const ChapterNotesSchema = z.object({
  topicName: z.string().min(2).max(80),
  notes: z
    .array(
      z.object({
        title: z.string().min(3).max(90),
        docType: z.enum(['syllabus', 'conceito', 'resumo', 'lei_norma', 'codigo']),
        tags: z.array(z.string()).min(1).max(8),
        wikilinks: z.array(z.string()).max(8),
        bodyMarkdown: z.string().min(40),
      })
    )
    .min(1)
    .max(5),
});

function mapJobRow(row: Record<string, unknown>): IngestionJob {
  return {
    id: String(row.id),
    trackId: String(row.track_id),
    sourceLabel: String(row.source_label ?? ''),
    status: row.status as IngestionJob['status'],
    totalChars: Number(row.total_chars ?? 0),
    totalChunks: Number(row.total_chunks ?? 0),
    totalChapters: Number(row.total_chapters ?? 0),
    completedChapters: Number(row.completed_chapters ?? 0),
    notesCreated: Number(row.notes_created ?? 0),
    topicsCreated: Number(row.topics_created ?? 0),
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function indexRawMaterialIntoChunks(
  supabase: SupabaseClient,
  userId: string,
  track: Pick<StudyTrack, 'id' | 'slug' | 'vaultFolder'>,
  rawText: string,
  sourceLabel: string,
  options: { chunkSize?: number; chunkOverlap?: number; relativePath?: string } = {}
): Promise<number> {
  const parsed = parseMarkdownNote(rawText, sourceLabel);
  const cleanBody = (parsed.body || rawText).trim();
  if (!cleanBody) return 0;

  const chunks = splitIntoRagChunks(cleanBody, {
    chunkSize: options.chunkSize ?? 1000,
    chunkOverlap: options.chunkOverlap ?? 150,
    defaultChapterTitle: parsed.title || sourceLabel,
  });
  if (chunks.length === 0) return 0;

  const contextualContents = chunks.map((c) => {
    const trimmed = c.content.trim();
    const header = `[${track.id} | ${c.chapterTitle}]`;
    return trimmed.startsWith('[') ? trimmed : `${header}\n${trimmed}`;
  });

  // Para lotes muito grandes (>40 chunks), usa embedding local ultrarrápido ou remoto com limite
  const preferRemote = chunks.length <= 40;
  const embeddings = await embedTextsBatch(contextualContents, {
    concurrency: 4,
    preferRemote,
  });

  const relPath =
    options.relativePath ?? `${track.vaultFolder || `10-Trilhas/${track.slug}`}/Materiais`;

  let savedCount = 0;
  for (let i = 0; i < chunks.length; i += 40) {
    const slice = chunks.slice(i, i + 40);
    const rows = slice.map((c, j) => ({
      user_id: userId,
      track_id: track.id,
      source_label: sourceLabel.slice(0, 120),
      chapter_title: c.chapterTitle,
      relative_path: relPath,
      chunk_index: c.chunkIndex,
      content: contextualContents[i + j],
      content_hash: c.contentHash,
      wikilinks: Array.from(new Set([...c.wikilinks, ...parsed.wikilinks])),
      embedding: toPgVectorLiteral(embeddings[i + j].vector),
    }));

    const { error } = await supabase
      .from('knowledge_chunks')
      .upsert(rows, { onConflict: 'user_id,track_id,content_hash' });
    if (!error) {
      savedCount += rows.length;
    }
  }

  return savedCount;
}

export async function reindexTrackChunks(
  supabase: SupabaseClient,
  userId: string,
  track: Pick<StudyTrack, 'id' | 'slug' | 'vaultFolder' | 'activeRagConfig'>,
  options: { clearExisting?: boolean; preferRemoteEmbeddings?: boolean } = {}
): Promise<number> {
  if (options.clearExisting) {
    await supabase
      .from('knowledge_chunks')
      .delete()
      .eq('user_id', userId)
      .eq('track_id', track.id);
  }

  const chunkSize = track.activeRagConfig?.chunkSize ?? 1000;
  const chunkOverlap = track.activeRagConfig?.chunkOverlap ?? 150;
  let totalIndexed = 0;

  if (track.id === 'ireb-cpre-fl') {
    const irebChunks = loadLocalKnowledgeBase();
    for (const unit of irebChunks) {
      const unitBody = `# ${unit.eu} — ${unit.title}\nPalavras-chave: ${unit.keywords.join(', ')}\n\n${unit.content}`;
      totalIndexed += await indexRawMaterialIntoChunks(
        supabase,
        userId,
        track,
        unitBody,
        `${unit.eu} — ${unit.title}`,
        {
          chunkSize,
          chunkOverlap,
          relativePath: `10-Trilhas/ireb-cpre-fl/Syllabus/${unit.id}.md`,
        }
      );
    }
  }

  const { data: docs } = await supabase
    .from('knowledge_documents')
    .select('title, relative_path, content_md, doc_type')
    .eq('user_id', userId)
    .eq('track_id', track.id)
    .neq('doc_type', 'moc');

  for (const d of docs ?? []) {
    // Evita duplicar unidades do syllabus se já indexadas diretamente acima
    const rel = String(d.relative_path ?? '');
    if (track.id === 'ireb-cpre-fl' && rel.includes('/Syllabus/')) continue;

    totalIndexed += await indexRawMaterialIntoChunks(
      supabase,
      userId,
      track,
      String(d.content_md),
      String(d.title),
      {
        chunkSize,
        chunkOverlap,
        relativePath: rel,
      }
    );
  }

  return totalIndexed;
}

export async function ensureTrackChunksIndexed(
  supabase: SupabaseClient | null,
  userId: string | null,
  track: StudyTrack
): Promise<number> {
  if (!supabase || !userId) return 0;

  try {
    const { count, error } = await supabase
      .from('knowledge_chunks')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('track_id', track.id);

    const minExpected = track.id === 'ireb-cpre-fl' ? loadLocalKnowledgeBase().length : 1;
    if (!error && Number(count ?? 0) >= minExpected) {
      return Number(count);
    }

    return await reindexTrackChunks(supabase, userId, track, {
      clearExisting: Number(count ?? 0) > 0 && Number(count ?? 0) < minExpected,
    });
  } catch {
    return 0;
  }
}

export async function listTrackIngestionJobs(
  supabase: SupabaseClient,
  trackId: string
): Promise<IngestionJob[]> {
  try {
    const { data, error } = await supabase
      .from('ingestion_jobs')
      .select('*')
      .eq('track_id', trackId)
      .order('created_at', { ascending: false })
      .limit(15);
    if (error || !data) return [];
    return data.map((r) => mapJobRow(r as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function enqueueTrackIngestionJob(
  supabase: SupabaseClient,
  userId: string,
  track: StudyTrack,
  rawText: string,
  sourceLabel: string
): Promise<{ job: IngestionJob; items: IngestionJobItem[] }> {
  // Camada 1: Indexa 100% dos chunks imediatamente (RAG pronto na hora!)
  const totalChunks = await indexRawMaterialIntoChunks(
    supabase,
    userId,
    track,
    rawText,
    sourceLabel,
    {
      chunkSize: track.activeRagConfig?.chunkSize ?? 1000,
      chunkOverlap: track.activeRagConfig?.chunkOverlap ?? 150,
    }
  );

  const chapters = splitIntoChapters(rawText, { fallbackTitle: track.title });
  const now = new Date().toISOString();

  const { data: jobRow, error: jobErr } = await supabase
    .from('ingestion_jobs')
    .insert({
      user_id: userId,
      track_id: track.id,
      source_label: sourceLabel.slice(0, 140),
      status: 'queued',
      total_chars: rawText.length,
      total_chunks: totalChunks,
      total_chapters: chapters.length,
      completed_chapters: 0,
      notes_created: 0,
      topics_created: 0,
      created_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  if (jobErr || !jobRow) {
    throw new Error(jobErr?.message || 'Erro ao criar job na fila de ingestão.');
  }

  const itemsToInsert = chapters.map((ch) => ({
    job_id: jobRow.id,
    user_id: userId,
    track_id: track.id,
    chapter_index: ch.chapterIndex,
    chapter_title: ch.chapterTitle,
    chapter_text: ch.chapterText,
    status: 'pending',
    attempts: 0,
    created_at: now,
    updated_at: now,
  }));

  const { data: insertedItems, error: itemsErr } = await supabase
    .from('ingestion_job_items')
    .insert(itemsToInsert)
    .select('id, job_id, chapter_index, chapter_title, status, attempts, error_message');

  if (itemsErr) throw new Error(itemsErr.message);

  return {
    job: mapJobRow(jobRow as Record<string, unknown>),
    items: (insertedItems ?? []).map((r) => ({
      id: String(r.id),
      jobId: String(r.job_id),
      chapterIndex: Number(r.chapter_index),
      chapterTitle: String(r.chapter_title),
      status: r.status as IngestionJobItem['status'],
      attempts: Number(r.attempts ?? 0),
      errorMessage: r.error_message ? String(r.error_message) : null,
    })),
  };
}

export async function processNextIngestionQueueStep(
  supabase: SupabaseClient,
  userId: string,
  track: StudyTrack,
  jobId: string
): Promise<{
  job: IngestionJob;
  processedItem: IngestionJobItem | null;
  notesInStep: number;
  finished: boolean;
}> {
  const { data: jobRow } = await supabase
    .from('ingestion_jobs')
    .select('*')
    .eq('id', jobId)
    .eq('user_id', userId)
    .single();

  if (!jobRow) throw new Error('Job de ingestão não encontrado.');

  const { data: nextItems } = await supabase
    .from('ingestion_job_items')
    .select('*')
    .eq('job_id', jobId)
    .in('status', ['pending', 'failed'])
    .lt('attempts', 2)
    .order('chapter_index', { ascending: true })
    .limit(1);

  const item = nextItems?.[0];
  if (!item) {
    // Finaliza (Reduce)
    await finalizeJobMoc(supabase, userId, track, jobId);
    const { data: finalJob } = await supabase
      .from('ingestion_jobs')
      .select('*')
      .eq('id', jobId)
      .single();
    return {
      job: mapJobRow((finalJob ?? jobRow) as Record<string, unknown>),
      processedItem: null,
      notesInStep: 0,
      finished: true,
    };
  }

  const now = new Date().toISOString();
  await supabase
    .from('ingestion_jobs')
    .update({ status: 'running', updated_at: now })
    .eq('id', jobId);
  await supabase
    .from('ingestion_job_items')
    .update({
      status: 'processing',
      attempts: Number(item.attempts ?? 0) + 1,
      updated_at: now,
    })
    .eq('id', item.id);

  const mocName = `_MOC-${sanitizeSegmentFallback(track.slug).toUpperCase()}`;
  const chapterTitle = String(item.chapter_title);
  const chapterText = String(item.chapter_text);

  let parsedNotes: z.infer<typeof ChapterNotesSchema> = {
    topicName: chapterTitle.slice(0, 50),
    notes: [
      {
        title: chapterTitle,
        docType: track.category === 'concurso' ? 'lei_norma' : 'conceito',
        tags: [track.slug, sanitizeSegmentFallback(chapterTitle)],
        wikilinks: [mocName],
        bodyMarkdown: `## ${chapterTitle}\n\n${chapterText}`,
      },
    ],
  };

  if (isAnyLangChainProviderConfigured()) {
    try {
      const res = await invokeStructuredWithLangChain({
        schema: ChapterNotesSchema,
        systemPrompt: [
          `Você destrincha capítulos para o Segundo Cérebro (Obsidian) da trilha "${track.title}".`,
          'Extraia o topicName principal e de 2 a 4 notas atômicas fiéis ao capítulo.',
          `Sempre conecte com [[${mocName}]] e outras notas do capítulo via wikilinks.`,
        ].join('\n'),
        userPrompt: `CAPÍTULO: ${chapterTitle}\n\nCONTEÚDO:\n${chapterText.slice(0, 7000)}`,
        temperature: 0.25,
        maxTokens: 2800,
      });
      parsedNotes = res.data;
    } catch {
      // mantém fallback estruturado com o conteúdo integral do capítulo
    }
  }

  const topicId = `${track.id}--${sanitizeSegmentFallback(parsedNotes.topicName)}-${Number(item.chapter_index) + 1}`;
  await supabase.from('track_topics').upsert(
    {
      id: topicId,
      track_id: track.id,
      user_id: userId,
      name: parsedNotes.topicName,
      slug: `${track.slug}-${sanitizeSegmentFallback(parsedNotes.topicName)}-${Number(item.chapter_index) + 1}`,
      description: `Extraído de ${chapterTitle}`,
      sort_order: Number(item.chapter_index) + 1,
    },
    { onConflict: 'id' }
  );

  const vaultStatus = isLocalVaultAvailable();
  const savedPaths: string[] = [];

  for (const n of parsedNotes.notes) {
    const docType = n.docType as KnowledgeDocType;
    const relPath = buildNoteRelativePath({
      trackSlug: track.slug,
      docType,
      title: n.title,
    });
    const tags = Array.from(new Set([track.slug, ...n.tags.map((t) => t.toLowerCase())]));
    const wikilinks = Array.from(new Set([mocName, ...n.wikilinks]));
    const contentMd = serializeMarkdownNote({
      title: n.title,
      trackId: track.id,
      topicId,
      docType,
      tags,
      wikilinks,
      body: n.bodyMarkdown,
    });

    if (vaultStatus.available) {
      try {
        writeNoteToLocalVault(relPath, contentMd, vaultStatus.path);
      } catch {
        // ignora falha de disco
      }
    }

    await supabase.from('knowledge_documents').upsert(
      {
        user_id: userId,
        track_id: track.id,
        topic_id: topicId,
        title: n.title,
        relative_path: relPath,
        doc_type: docType,
        content_md: contentMd,
        tags,
        wikilinks: extractWikilinks(contentMd),
        content_hash: computeMarkdownHash(contentMd),
        source_origin: 'ai_agent',
        last_synced_at: now,
        updated_at: now,
      },
      { onConflict: 'user_id,relative_path' }
    );
    savedPaths.push(relPath);
  }

  await supabase
    .from('ingestion_job_items')
    .update({
      status: 'done',
      generated_notes: savedPaths,
      updated_at: new Date().toISOString(),
    })
    .eq('id', item.id);

  const nextCompleted = Number(jobRow.completed_chapters ?? 0) + 1;
  const nextNotesCreated = Number(jobRow.notes_created ?? 0) + savedPaths.length;
  const nextTopicsCreated = Number(jobRow.topics_created ?? 0) + 1;
  const allDone = nextCompleted >= Number(jobRow.total_chapters ?? 1);

  if (allDone) {
    await finalizeJobMoc(supabase, userId, track, jobId);
  }

  const { data: updatedJob } = await supabase
    .from('ingestion_jobs')
    .update({
      completed_chapters: nextCompleted,
      notes_created: nextNotesCreated,
      topics_created: nextTopicsCreated,
      status: allDone ? 'completed' : 'running',
      updated_at: new Date().toISOString(),
    })
    .eq('id', jobId)
    .select('*')
    .single();

  return {
    job: mapJobRow((updatedJob ?? jobRow) as Record<string, unknown>),
    processedItem: {
      id: String(item.id),
      jobId,
      chapterIndex: Number(item.chapter_index),
      chapterTitle,
      status: 'done',
      attempts: Number(item.attempts ?? 0) + 1,
    },
    notesInStep: savedPaths.length,
    finished: allDone,
  };
}

async function finalizeJobMoc(
  supabase: SupabaseClient,
  userId: string,
  track: StudyTrack,
  jobId: string
): Promise<void> {
  const { data: allDocs } = await supabase
    .from('knowledge_documents')
    .select('title, relative_path, doc_type')
    .eq('user_id', userId)
    .eq('track_id', track.id)
    .neq('doc_type', 'moc');

  const mocName = `_MOC-${sanitizeSegmentFallback(track.slug).toUpperCase()}`;
  const mocRel = `${track.vaultFolder || `10-Trilhas/${track.slug}`}/${mocName}.md`.replace(
    /\\/g,
    '/'
  );
  const links = (allDocs ?? []).map((d) => {
    const slug = String(d.relative_path).split('/').pop()?.replace(/\.md$/i, '') ?? String(d.title);
    return `- [[${slug}|${String(d.title)}]] (${String(d.doc_type)})`;
  });

  const mocMd = serializeMarkdownNote({
    title: `MOC — ${track.title}`,
    trackId: track.id,
    docType: 'moc',
    tags: ['moc', track.category, track.slug],
    wikilinks: ['00-Home-Segundo-Cerebro'],
    body: [
      `# 🧭 ${track.title}`,
      '',
      track.description || `Segundo Cérebro estruturado de ${track.title}.`,
      '',
      `## Notas Conectadas (${links.length})`,
      ...links,
      '',
      '## Voltar',
      '- [[00-Home-Segundo-Cerebro]]',
    ].join('\n'),
  });

  const vaultStatus = isLocalVaultAvailable();
  if (vaultStatus.available) {
    try {
      writeNoteToLocalVault(mocRel, mocMd, vaultStatus.path);
    } catch {
      // ignora
    }
  }

  const now = new Date().toISOString();
  await supabase.from('knowledge_documents').upsert(
    {
      user_id: userId,
      track_id: track.id,
      topic_id: null,
      title: `MOC — ${track.title}`,
      relative_path: mocRel,
      doc_type: 'moc',
      content_md: mocMd,
      tags: ['moc', track.category, track.slug],
      wikilinks: extractWikilinks(mocMd),
      content_hash: computeMarkdownHash(mocMd),
      source_origin: 'ai_agent',
      last_synced_at: now,
      updated_at: now,
    },
    { onConflict: 'user_id,relative_path' }
  );

  await supabase
    .from('ingestion_jobs')
    .update({ status: 'completed', updated_at: now })
    .eq('id', jobId);
}
