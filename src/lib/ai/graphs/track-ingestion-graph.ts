import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  invokeStructuredWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import { recordGraphRun } from '@/lib/ai/graphs/trace-store';
import {
  computeMarkdownHash,
  extractWikilinks,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import { sanitizeSegmentFallback } from '@/lib/obsidian/helpers';
import {
  buildNoteRelativePath,
  isLocalVaultAvailable,
  writeNoteToLocalVault,
} from '@/lib/obsidian/vault-sync';
import type { GraphTraceStep, KnowledgeDocType, StudyTrack, TrackCategory } from '@/types/domain';

const CurriculumSchema = z.object({
  trackTitle: z.string().min(2).max(90).optional(),
  category: z
    .enum(['certificacao', 'concurso', 'tecnologia', 'idioma', 'academico', 'outro'])
    .optional(),
  description: z.string().max(400).optional(),
  tutorPersona: z.string().max(600).optional(),
  examRules: z.string().max(600).optional(),
  topics: z
    .array(
      z.object({
        name: z.string().min(2).max(80),
        description: z.string().max(240).optional().default(''),
      })
    )
    .min(1)
    .max(12),
  plannedNotes: z
    .array(
      z.object({
        title: z.string().min(3).max(90),
        topicName: z.string().min(2).max(80),
        docType: z.enum(['syllabus', 'conceito', 'resumo', 'lei_norma', 'codigo']),
        keyConcepts: z.array(z.string()).min(1).max(6),
        relatedTitles: z.array(z.string()).max(6).optional().default([]),
      })
    )
    .min(1)
    .max(15),
});

const AtomicNotesBatchSchema = z.object({
  notes: z
    .array(
      z.object({
        title: z.string().min(3).max(90),
        topicName: z.string().min(2).max(80),
        docType: z.enum(['syllabus', 'conceito', 'resumo', 'lei_norma', 'codigo']),
        tags: z.array(z.string()).min(1).max(8),
        wikilinks: z.array(z.string()).max(8),
        bodyMarkdown: z.string().min(40),
      })
    )
    .min(1)
    .max(15),
});

export interface IngestedNoteSummary {
  title: string;
  topicName: string;
  docType: KnowledgeDocType;
  relativePath: string;
  tags: string[];
  wikilinks: string[];
}

export interface TrackIngestionResult {
  topicsCreated: Array<{ id: string; name: string }>;
  notesCreated: number;
  writtenToLocalVault: boolean;
  mocRelativePath: string;
  notes: IngestedNoteSummary[];
  inferredTrack?: {
    title: string;
    category: TrackCategory;
    description: string;
  };
  providerUsed: string;
  trace: GraphTraceStep[];
}

interface InternalPreparedNote {
  title: string;
  topicName: string;
  docType: KnowledgeDocType;
  tags: string[];
  wikilinks: string[];
  bodyMarkdown: string;
}

const IngestionState = Annotation.Root({
  track: Annotation<StudyTrack>(),
  rawMaterial: Annotation<string>(),
  sourceLabel: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'Material enviado',
  }),
  persistToStorage: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => true,
  }),
  supabase: Annotation<SupabaseClient | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  userId: Annotation<string | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  chunks: Annotation<string[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  curriculum: Annotation<z.infer<typeof CurriculumSchema> | null>({
    reducer: (_, b) => b,
    default: () => null,
  }),
  preparedNotes: Annotation<InternalPreparedNote[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  topicsCreated: Annotation<Array<{ id: string; name: string }>>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  notesSummary: Annotation<IngestedNoteSummary[]>({
    reducer: (_, b) => b,
    default: () => [],
  }),
  writtenToLocalVault: Annotation<boolean>({
    reducer: (_, b) => b,
    default: () => false,
  }),
  mocRelativePath: Annotation<string>({
    reducer: (_, b) => b,
    default: () => '',
  }),
  providerUsed: Annotation<string>({
    reducer: (_, b) => b,
    default: () => 'ingestion-estruturado-local',
  }),
  trace: Annotation<GraphTraceStep[]>({
    reducer: (prev, next) => [...prev, ...next],
    default: () => [],
  }),
});

function splitMaterialIntoChunks(raw: string): string[] {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 120000);

  if (!normalized) return [];

  // Tenta separar por headings Markdown (# ou ##) primeiro
  const headingSections = normalized
    .split(/\n(?=#{1,2}\s+)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40);

  if (headingSections.length >= 2 && headingSections.length <= 16) {
    return headingSections.map((s) => s.slice(0, 6000));
  }

  const sourceBlocks =
    headingSections.length >= 2
      ? headingSections
      : normalized
          .split(/\n\n+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const chunks: string[] = [];
  let buffer = '';
  for (const block of sourceBlocks) {
    if ((buffer + '\n\n' + block).length > 6000 && buffer.length > 0) {
      chunks.push(buffer.trim());
      buffer = block.slice(0, 6000);
    } else {
      buffer = buffer ? `${buffer}\n\n${block}` : block;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());

  return chunks.slice(0, 16);
}

function inferCategoryFromText(text: string): TrackCategory {
  const lower = text.toLowerCase();
  if (/(concurso|banca|cespe|cebraspe|fgv|fcc|edital|art\.|lei nº|constitui|decreto|administrativo)/.test(lower)) {
    return 'concurso';
  }
  if (/(certifica|syllabus|exam|aws|azure|gcp|ireb|scrum|pmp|itil|comptia|oracle)/.test(lower)) {
    return 'certificacao';
  }
  if (/(api|codigo|código|sql|react|typescript|python|docker|kubernetes|langgraph|langchain|banco de dados|arquitetura)/.test(lower)) {
    return 'tecnologia';
  }
  if (/(english|grammar|vocabulary|spanish|idioma|listening|reading)/.test(lower)) {
    return 'idioma';
  }
  return 'academico';
}

const ACCENT_BY_CATEGORY: Record<TrackCategory, string> = {
  certificacao: '#4f46e5',
  concurso: '#0f766e',
  tecnologia: '#7c3aed',
  idioma: '#0284c7',
  academico: '#d97706',
  outro: '#52525b',
};

function buildDeterministicCurriculum(
  chunks: string[],
  track: StudyTrack
): z.infer<typeof CurriculumSchema> {
  const limited = chunks.slice(0, 4);
  const combined = limited.join('\n');
  const category = inferCategoryFromText(combined);
  const topics: Array<{ name: string; description: string }> = [];
  const plannedNotes: z.infer<typeof CurriculumSchema>['plannedNotes'] = [];

  limited.forEach((chunk, idx) => {
    const headingMatch = chunk.match(/^#{1,3}\s+(.+)$/m);
    const firstSentence = chunk.replace(/^#+\s+/, '').split(/[\n.]/)[0]?.trim() ?? '';
    const title = (headingMatch?.[1] || firstSentence || `${track.title} — Módulo ${idx + 1}`)
      .replace(/[*_`]/g, '')
      .slice(0, 72);
    const topicName = title.slice(0, 50) || `Módulo ${idx + 1}`;

    topics.push({
      name: topicName,
      description: `Conteúdo base extraído de ${track.title}`,
    });
    plannedNotes.push({
      title,
      topicName,
      docType: category === 'concurso' ? 'lei_norma' : category === 'tecnologia' ? 'codigo' : 'conceito',
      keyConcepts: [topicName],
      relatedTitles: [],
    });
  });

  for (let i = 0; i < plannedNotes.length; i++) {
    plannedNotes[i].relatedTitles = plannedNotes
      .filter((_, j) => j !== i)
      .slice(0, 3)
      .map((n) => n.title);
  }

  const inferredTitle =
    track.title && track.title !== 'Nova Trilha'
      ? track.title
      : topics[0]?.name || 'Trilha de Estudo';

  return {
    trackTitle: inferredTitle,
    category,
    description: `Trilha estruturada automaticamente sobre ${inferredTitle} (${topics.length} módulos).`,
    tutorPersona: `Mentor especialista em ${inferredTitle}, didático e focado nas notas desta trilha.`,
    examRules: `Questões objetivas fiéis ao conteúdo base de ${inferredTitle}.`,
    topics,
    plannedNotes,
  };
}

function buildDeterministicNotes(
  chunks: string[],
  curriculum: z.infer<typeof CurriculumSchema>,
  track: StudyTrack
): InternalPreparedNote[] {
  const mocName = `_MOC-${sanitizeSegmentFallback(track.slug).toUpperCase()}`;
  return curriculum.plannedNotes.map((plan, idx) => {
    const chunkText = chunks[idx] ?? chunks[0] ?? track.description;
    const links = Array.from(new Set([mocName, ...(plan.relatedTitles ?? [])]));
    return {
      title: plan.title,
      topicName: plan.topicName,
      docType: plan.docType,
      tags: [track.slug, track.category, sanitizeSegmentFallback(plan.topicName)],
      wikilinks: links,
      bodyMarkdown: [
        `## Síntese Base (${plan.topicName})`,
        '',
        chunkText,
        '',
        '## Pontos-Chave para Revisão',
        ...plan.keyConcepts.map((c) => `- **${c}**`),
      ].join('\n'),
    };
  });
}

const ingestionWorkflow = new StateGraph(IngestionState)
  .addNode('chunk_source_material', async (state) => {
    const start = Date.now();
    const chunks = splitMaterialIntoChunks(state.rawMaterial);
    return {
      chunks,
      trace: [
        {
          node: 'chunk_source_material',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `${chunks.length} bloco(s) semântico(s) extraído(s) (${state.rawMaterial.length} chars) de ${state.sourceLabel}`,
        },
      ],
    };
  })
  .addNode('extract_curriculum_and_topics', async (state) => {
    const start = Date.now();
    if (!isAnyLangChainProviderConfigured() || state.chunks.length === 0) {
      const det = buildDeterministicCurriculum(state.chunks, state.track);
      return {
        curriculum: det,
        providerUsed: 'ingestion-estruturado-local',
        trace: [
          {
            node: 'extract_curriculum_and_topics',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: `${det.topics.length} tópico(s) e ${det.plannedNotes.length} nota(s) planejada(s) localmente`,
          },
        ],
      };
    }

    try {
      const digest = state.chunks
        .map((c, i) => `--- BLOCO ${i + 1} ---\n${c.slice(0, 1600)}`)
        .join('\n\n')
        .slice(0, 24000);

      const res = await invokeStructuredWithLangChain({
        schema: CurriculumSchema,
        systemPrompt: [
          `Você é um arquiteto de currículo e Segundo Cérebro (Obsidian) para a trilha "${state.track.title}".`,
          'Analise EXCLUSIVAMENTE o material enviado e:',
          '1. Infira trackTitle (nome limpo do tema/certificação/concurso), category (certificacao|concurso|tecnologia|idioma|academico|outro), description curta, tutorPersona e examRules.',
          '2. Proponha de 3 a 12 tópicos de estudo e de 3 a 15 notas atômicas estruturadas cobrindo todo o material.',
          '3. Conecte as notas entre si usando relatedTitles com os próprios títulos propostos.',
        ].join('\n'),
        userPrompt: `Material (${state.sourceLabel}):\n\n${digest}`,
        temperature: 0.2,
        maxTokens: 2400,
      });

      return {
        curriculum: res.data,
        providerUsed: `${res.provider}:${res.modelName}`,
        trace: [
          {
            node: 'extract_curriculum_and_topics',
            status: 'ok',
            durationMs: Date.now() - start,
            summary: `${res.data.topics.length} tópico(s) e ${res.data.plannedNotes.length} nota(s) planejada(s) via ${res.displayLabel}`,
          },
        ],
      };
    } catch {
      const det = buildDeterministicCurriculum(state.chunks, state.track);
      return {
        curriculum: det,
        providerUsed: 'ingestion-estruturado-local',
        trace: [
          {
            node: 'extract_curriculum_and_topics',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: 'Fallback estrutural acionado para mapeamento de tópicos',
          },
        ],
      };
    }
  })
  .addNode('decompose_atomic_notes', async (state) => {
    const start = Date.now();
    const curriculum =
      state.curriculum ?? buildDeterministicCurriculum(state.chunks, state.track);
    const mocName = `_MOC-${sanitizeSegmentFallback(state.track.slug).toUpperCase()}`;

    if (!isAnyLangChainProviderConfigured() || state.chunks.length === 0) {
      const notes = buildDeterministicNotes(state.chunks, curriculum, state.track);
      return {
        preparedNotes: notes,
        trace: [
          {
            node: 'decompose_atomic_notes',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: `${notes.length} nota(s) atômica(s) estruturada(s) localmente`,
          },
        ],
      };
    }

    try {
      const fullJoined = state.chunks.join('\n\n');
      const SUB_BATCH = 5;
      const allPrepared: InternalPreparedNote[] = [];
      let lastDisplayLabel = 'LangChain';
      let lastProviderStr = state.providerUsed;

      for (let i = 0; i < curriculum.plannedNotes.length; i += SUB_BATCH) {
        const planSlice = curriculum.plannedNotes.slice(i, i + SUB_BATCH);
        const totalBatches = Math.ceil(curriculum.plannedNotes.length / SUB_BATCH);
        const batchIdx = Math.floor(i / SUB_BATCH);
        const windowSize = 14000;
        let contextWindow = fullJoined.slice(0, windowSize);
        if (fullJoined.length > windowSize && totalBatches > 1) {
          const offset = Math.floor(
            ((fullJoined.length - windowSize) * batchIdx) / (totalBatches - 1)
          );
          contextWindow = fullJoined.slice(offset, offset + windowSize);
        }

        const res = await invokeStructuredWithLangChain({
          schema: AtomicNotesBatchSchema,
          systemPrompt: [
            `Você redige notas atômicas de alto nível em Markdown para Obsidian sobre "${state.track.title}".`,
            'REGRAS ESTRITAS:',
            '1. Baseie-se fielmente no material fornecido (nunca invente artigos de lei, APIs ou definições ausentes).',
            '2. Cada nota deve ter seções claras: Definição/Síntese, Pontos-Chave de Prova e Pegadinhas/Exceções.',
            `3. Inclua "${mocName}" e títulos das outras notas planejadas em wikilinks e no corpo com [[Nome da Nota]].`,
          ].join('\n'),
          userPrompt: [
            `PLANO DE NOTAS (lote ${batchIdx + 1}/${totalBatches}):\n${JSON.stringify(planSlice, null, 2)}`,
            `TÍTULOS EXISTENTES NA TRILHA PARA CONECTAR:\n${curriculum.plannedNotes.map((p) => p.title).join(' | ')}`,
            `CONTEÚDO-FONTE:\n${contextWindow}`,
          ].join('\n\n'),
          temperature: 0.25,
          maxTokens: 3500,
        });

        lastDisplayLabel = res.displayLabel;
        lastProviderStr = `${res.provider}:${res.modelName}`;
        for (const n of res.data.notes) {
          allPrepared.push({
            title: n.title.trim(),
            topicName: n.topicName.trim(),
            docType: n.docType,
            tags: Array.from(new Set([state.track.slug, ...n.tags.map((t) => t.toLowerCase())])),
            wikilinks: Array.from(new Set([mocName, ...n.wikilinks])),
            bodyMarkdown: n.bodyMarkdown.trim(),
          });
        }
      }

      return {
        preparedNotes: allPrepared,
        providerUsed: lastProviderStr,
        trace: [
          {
            node: 'decompose_atomic_notes',
            status: 'ok',
            durationMs: Date.now() - start,
            summary: `${allPrepared.length} nota(s) atômica(s) destrinchada(s) via ${lastDisplayLabel}`,
          },
        ],
      };
    } catch {
      const notes = buildDeterministicNotes(state.chunks, curriculum, state.track);
      return {
        preparedNotes: notes,
        trace: [
          {
            node: 'decompose_atomic_notes',
            status: 'fallback',
            durationMs: Date.now() - start,
            summary: `${notes.length} nota(s) gerada(s) por fallback estrutural`,
          },
        ],
      };
    }
  })
  .addNode('persist_track_brain', async (state) => {
    const start = Date.now();
    const curriculum =
      state.curriculum ?? buildDeterministicCurriculum(state.chunks, state.track);
    const notes = state.preparedNotes;
    const mocName = `_MOC-${sanitizeSegmentFallback(state.track.slug).toUpperCase()}`;
    const mocRel = `${state.track.vaultFolder || `10-Trilhas/${state.track.slug}`}/${mocName}.md`.replace(
      /\\/g,
      '/'
    );

    const topicsCreated: Array<{ id: string; name: string }> = curriculum.topics.map((t, idx) => ({
      id: `${state.track.id}--${sanitizeSegmentFallback(t.name)}-${idx + 1}`,
      name: t.name,
    }));

    const topicIdByName = new Map<string, string>();
    topicsCreated.forEach((t) => topicIdByName.set(t.name.toLowerCase(), t.id));

    const summaryItems: IngestedNoteSummary[] = notes.map((n) => ({
      title: n.title,
      topicName: n.topicName,
      docType: n.docType,
      relativePath: buildNoteRelativePath({
        trackSlug: state.track.slug,
        docType: n.docType,
        title: n.title,
      }),
      tags: n.tags,
      wikilinks: n.wikilinks,
    }));

    if (!state.persistToStorage) {
      return {
        topicsCreated,
        notesSummary: summaryItems,
        writtenToLocalVault: false,
        mocRelativePath: mocRel,
        trace: [
          {
            node: 'persist_track_brain',
            status: 'skipped',
            durationMs: Date.now() - start,
            summary: 'Modo preview: tópicos e notas preparados sem escrita em disco/banco',
          },
        ],
      };
    }

    const vaultStatus = isLocalVaultAvailable();
    let writtenToLocalVault = false;

    // 1. Atualiza metadados auto-inferidos e tópicos da trilha no Supabase
    const inferredCategory: TrackCategory =
      curriculum.category ?? inferCategoryFromText(state.rawMaterial);
    const shouldReplaceTitle =
      !state.track.title ||
      state.track.title.trim() === '' ||
      state.track.title === 'Nova Trilha';
    const finalTrackTitle =
      shouldReplaceTitle && curriculum.trackTitle?.trim()
        ? curriculum.trackTitle.trim()
        : state.track.title;
    const finalDescription =
      curriculum.description?.trim() || state.track.description;

    if (state.supabase && state.userId) {
      try {
        if (!state.track.isBuiltin) {
          await state.supabase
            .from('study_tracks')
            .update({
              title: finalTrackTitle,
              category: inferredCategory,
              accent_color: ACCENT_BY_CATEGORY[inferredCategory] ?? state.track.accentColor,
              description: finalDescription,
              tutor_persona: curriculum.tutorPersona?.trim() || state.track.tutorPersona,
              exam_rules: curriculum.examRules?.trim() || state.track.examRules,
              updated_at: new Date().toISOString(),
            })
            .eq('id', state.track.id)
            .eq('user_id', state.userId);
        }

        const { count: qCount } = await state.supabase
          .from('track_questions')
          .select('codigo', { count: 'exact', head: true })
          .eq('track_id', state.track.id);

        if ((qCount ?? 0) === 0 && !state.track.isBuiltin) {
          await state.supabase
            .from('track_topics')
            .delete()
            .eq('track_id', state.track.id)
            .eq('user_id', state.userId);
        }

        const topicRows = topicsCreated.map((t, idx) => ({
          id: t.id,
          track_id: state.track.id,
          user_id: state.userId,
          name: t.name,
          slug: `${state.track.slug}-${sanitizeSegmentFallback(t.name)}-${idx + 1}`,
          description: curriculum.topics[idx]?.description ?? '',
          sort_order: idx + 1,
        }));
        await state.supabase.from('track_topics').upsert(topicRows, { onConflict: 'id' });
      } catch {
        // segue para gravação das notas
      }
    }

    // 2. Grava cada nota no Vault local + Supabase
    const now = new Date().toISOString();
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const relPath = summaryItems[i].relativePath;
      const topicId =
        topicIdByName.get(n.topicName.toLowerCase()) ?? topicsCreated[0]?.id ?? null;

      const contentMd = serializeMarkdownNote({
        title: n.title,
        trackId: state.track.id,
        topicId,
        docType: n.docType,
        tags: n.tags,
        wikilinks: n.wikilinks,
        body: n.bodyMarkdown,
      });

      if (vaultStatus.available) {
        try {
          writeNoteToLocalVault(relPath, contentMd, vaultStatus.path);
          writtenToLocalVault = true;
        } catch {
          // continua com Supabase
        }
      }

      if (state.supabase && state.userId) {
        try {
          await state.supabase.from('knowledge_documents').upsert(
            {
              user_id: state.userId,
              track_id: state.track.id,
              topic_id: topicId,
              title: n.title,
              relative_path: relPath,
              doc_type: n.docType,
              content_md: contentMd,
              tags: n.tags,
              wikilinks: extractWikilinks(contentMd),
              content_hash: computeMarkdownHash(contentMd),
              source_origin: 'ai_agent',
              last_synced_at: now,
              updated_at: now,
            },
            { onConflict: 'user_id,relative_path' }
          );
        } catch {
          // ignora erro individual para não abortar o lote
        }
      }
    }

    // 3. Atualiza o MOC da trilha conectando todas as notas destrinchadas
    const mocBody = [
      `# 🧭 ${state.track.title}`,
      '',
      state.track.description || `Segundo Cérebro estruturado de ${state.track.title}.`,
      '',
      '## Tópicos Estruturados',
      ...topicsCreated.map((t) => `- **${t.name}**`),
      '',
      '## Notas Destrinchadas',
      ...summaryItems.map((item) => {
        const fileSlug = item.relativePath.split('/').pop()?.replace(/\.md$/i, '') ?? item.title;
        return `- [[${fileSlug}|${item.title}]] (${item.docType})`;
      }),
      '',
      '## Voltar',
      '- [[00-Home-Segundo-Cerebro]]',
    ].join('\n');

    const mocMd = serializeMarkdownNote({
      title: `MOC — ${state.track.title}`,
      trackId: state.track.id,
      docType: 'moc',
      tags: ['moc', state.track.category, state.track.slug],
      wikilinks: ['00-Home-Segundo-Cerebro'],
      body: mocBody,
    });

    if (vaultStatus.available) {
      try {
        writeNoteToLocalVault(mocRel, mocMd, vaultStatus.path);
      } catch {
        // ignora
      }
    }

    if (state.supabase && state.userId) {
      try {
        await state.supabase.from('knowledge_documents').upsert(
          {
            user_id: state.userId,
            track_id: state.track.id,
            topic_id: null,
            title: `MOC — ${state.track.title}`,
            relative_path: mocRel,
            doc_type: 'moc',
            content_md: mocMd,
            tags: ['moc', state.track.category, state.track.slug],
            wikilinks: extractWikilinks(mocMd),
            content_hash: computeMarkdownHash(mocMd),
            source_origin: 'ai_agent',
            last_synced_at: now,
            updated_at: now,
          },
          { onConflict: 'user_id,relative_path' }
        );
      } catch {
        // ignora
      }
    }

    return {
      topicsCreated,
      notesSummary: summaryItems,
      writtenToLocalVault,
      mocRelativePath: mocRel,
      trace: [
        {
          node: 'persist_track_brain',
          status: 'ok',
          durationMs: Date.now() - start,
          summary: `${topicsCreated.length} tópico(s) e ${summaryItems.length} nota(s) salvos no Segundo Cérebro (${writtenToLocalVault ? 'Obsidian + Supabase' : 'Supabase'})`,
          details: mocRel,
        },
      ],
    };
  })
  .addEdge(START, 'chunk_source_material')
  .addEdge('chunk_source_material', 'extract_curriculum_and_topics')
  .addEdge('extract_curriculum_and_topics', 'decompose_atomic_notes')
  .addEdge('decompose_atomic_notes', 'persist_track_brain')
  .addEdge('persist_track_brain', END)
  .compile();

export async function runTrackIngestionGraph(params: {
  track: StudyTrack;
  rawMaterial: string;
  sourceLabel?: string;
  persistToStorage?: boolean;
  supabase?: SupabaseClient | null;
  userId?: string | null;
}): Promise<TrackIngestionResult> {
  const startedAt = Date.now();
  const finalState = await ingestionWorkflow.invoke({
    track: params.track,
    rawMaterial: params.rawMaterial,
    sourceLabel: params.sourceLabel ?? 'Conteúdo da trilha',
    persistToStorage: params.persistToStorage !== false,
    supabase: params.supabase ?? null,
    userId: params.userId ?? null,
  });

  await recordGraphRun(params.supabase, params.userId, {
    trackId: params.track.id,
    graphName: 'track_ingestion_graph',
    threadId: `ingest-${params.track.id}-${Date.now()}`,
    inputSummary: `Ingestão de base para ${params.track.title} (${params.sourceLabel ?? 'conteúdo'})`,
    traceSteps: finalState.trace,
    providerUsed: finalState.providerUsed,
    status: 'completed',
    durationMs: Date.now() - startedAt,
  });

  const curriculum = finalState.curriculum;
  const inferredCategory: TrackCategory =
    curriculum?.category ?? params.track.category;
  const inferredTitle =
    (!params.track.title || params.track.title === 'Nova Trilha') && curriculum?.trackTitle
      ? curriculum.trackTitle
      : params.track.title;

  return {
    topicsCreated: finalState.topicsCreated,
    notesCreated: finalState.notesSummary.length,
    writtenToLocalVault: finalState.writtenToLocalVault,
    mocRelativePath: finalState.mocRelativePath,
    notes: finalState.notesSummary,
    inferredTrack: {
      title: inferredTitle,
      category: inferredCategory,
      description: curriculum?.description ?? params.track.description,
    },
    providerUsed: finalState.providerUsed,
    trace: finalState.trace,
  };
}
