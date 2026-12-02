import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_APP_SETTINGS } from '@/lib/db';
import { computeMasteryLevel, computeNextSpacedReview, evaluateAnswer, normalizeAnswerSet } from '@/lib/evaluation';
import { runTutorGraph } from '@/lib/ai/graphs/tutor-graph';
import { validateA2UISurface } from '@/lib/a2ui/catalog';
import { buildTutorA2UISurface } from '@/lib/a2ui/tutor-surface-builder';
import { sanitizeSegmentFallback } from '@/lib/obsidian/helpers';
import { ensureTrackVaultScaffold } from '@/lib/obsidian/vault-sync';
import { DEFAULT_QUESTION_TOPIC_MAP, DEFAULT_TOPICS } from '@/lib/taxonomy';
import type {
  AIExplanationRecord,
  AIExplanationWithTrace,
  AppSettings,
  AttemptRecord,
  DifficultyRating,
  ExamConfig,
  ExamSession,
  ExamSessionDetail,
  ExamSessionItem,
  NoteRecord,
  QuestionType,
  QuestionWithProgress,
  RawQuestion,
  SourceQuestion,
  SpacedRepetitionRecord,
  StudyRecommendation,
  StudyTrack,
  RagConfig,
  Topic,
  TopicPerformance,
  TrackCategory,
} from '@/types/domain';

let cachedSourceQuestions: SourceQuestion[] | null = null;
let cachedRawQuestions: RawQuestion[] | null = null;

function resolveStaticImageUrl(codigo: string, imagem: string | null): {
  managedImageUrl: string | null;
  imageMissing: boolean;
} {
  if (!imagem) return { managedImageUrl: null, imageMissing: false };
  const mediaDir = path.join(process.cwd(), 'public', 'media', 'questoes');
  const ext = path.extname(imagem) || '.png';
  const byCode = `${codigo}${ext}`;
  if (fs.existsSync(path.join(mediaDir, byCode))) {
    return { managedImageUrl: `/media/questoes/${encodeURIComponent(byCode)}?v=2`, imageMissing: false };
  }
  const byBase = path.basename(imagem);
  if (fs.existsSync(path.join(mediaDir, byBase))) {
    return { managedImageUrl: `/media/questoes/${encodeURIComponent(byBase)}?v=2`, imageMissing: false };
  }
  return { managedImageUrl: null, imageMissing: true };
}

export function loadStaticRawQuestions(): RawQuestion[] {
  if (cachedRawQuestions) return cachedRawQuestions;
  const filePath = path.join(process.cwd(), 'data', 'source', 'questoes.json');
  const rawText = fs.readFileSync(filePath, 'utf8');
  cachedRawQuestions = JSON.parse(rawText) as RawQuestion[];
  return cachedRawQuestions;
}

export function loadStaticSourceQuestions(): SourceQuestion[] {
  if (cachedSourceQuestions) return cachedSourceQuestions;
  const raw = loadStaticRawQuestions();
  cachedSourceQuestions = raw.map((q) => {
    const img = resolveStaticImageUrl(q.codigo, q.imagem);
    return {
      ...q,
      trackId: 'ireb-cpre-fl',
      sourceOrigin: 'builtin',
      topicId: DEFAULT_QUESTION_TOPIC_MAP[q.codigo] ?? null,
      managedImageUrl: img.managedImageUrl,
      imageMissing: img.imageMissing,
      adminMinSelections: null,
      adminMaxSelections: null,
    };
  });
  return cachedSourceQuestions;
}

export function getStaticTopics(): Topic[] {
  return DEFAULT_TOPICS.map((t) => ({ ...t, trackId: 'ireb-cpre-fl' }));
}

export const DEFAULT_RAG_CONFIG: RagConfig = {
  strategy: 'hybrid_rrf',
  topK: 5,
  chunkSize: 1000,
  chunkOverlap: 150,
  autoSelected: false,
  lastOptimizedAt: null,
  winnerScore: null,
};

export const BUILTIN_IREB_TRACK: StudyTrack = {
  id: 'ireb-cpre-fl',
  userId: null,
  slug: 'ireb-cpre-fl',
  title: 'IREB CPRE-FL',
  category: 'certificacao',
  description:
    'Certificação internacional IREB Certified Professional for Requirements Engineering — Foundation Level (Syllabus v3.2).',
  accentColor: '#4f46e5',
  icon: 'GraduationCap',
  vaultFolder: '10-Trilhas/ireb-cpre-fl',
  tutorPersona:
    'Professor especialista em Engenharia de Requisitos (IREB CPRE-FL), didático, socrático e fiel à terminologia oficial do Syllabus.',
  examRules:
    'Certificação internacional IREB CPRE Foundation Level (Syllabus v3.2). Questões objetivas de resposta única e múltipla escolha com rigor terminológico.',
  isBuiltin: true,
  activeRagConfig: DEFAULT_RAG_CONFIG,
  createdAt: '2026-11-23T00:00:00.000Z',
  updatedAt: '2026-11-23T00:00:00.000Z',
};

function mapTrackRow(row: Record<string, unknown>): StudyTrack {
  const rawCfg = (row.active_rag_config as Partial<RagConfig> | null) ?? null;
  const activeRagConfig: RagConfig = {
    strategy: rawCfg?.strategy ?? 'hybrid_rrf',
    topK: Number(rawCfg?.topK ?? 5),
    chunkSize: Number(rawCfg?.chunkSize ?? 1000),
    chunkOverlap: Number(rawCfg?.chunkOverlap ?? 150),
    autoSelected: Boolean(rawCfg?.autoSelected),
    lastOptimizedAt: rawCfg?.lastOptimizedAt ?? null,
    winnerScore: rawCfg?.winnerScore ?? null,
  };
  return {
    id: String(row.id),
    userId: row.user_id ? String(row.user_id) : null,
    slug: String(row.slug),
    title: String(row.title),
    category: (row.category as TrackCategory) || 'outro',
    description: String(row.description ?? ''),
    accentColor: String(row.accent_color ?? '#4f46e5'),
    icon: String(row.icon ?? 'GraduationCap'),
    vaultFolder: String(row.vault_folder ?? `10-Trilhas/${String(row.slug)}`),
    tutorPersona: String(row.tutor_persona ?? ''),
    examRules: String(row.exam_rules ?? ''),
    isBuiltin: Boolean(row.is_builtin),
    activeRagConfig,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

export async function cloudListTracks(
  supabase: SupabaseClient,
  options: { withStats?: boolean } = {}
): Promise<StudyTrack[]> {
  let tracks: StudyTrack[] = [BUILTIN_IREB_TRACK];
  try {
    const { data, error } = await supabase
      .from('study_tracks')
      .select('*')
      .order('is_builtin', { ascending: false })
      .order('created_at', { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      const mapped = data.map((r) => mapTrackRow(r as Record<string, unknown>));
      if (!mapped.some((t) => t.id === 'ireb-cpre-fl')) {
        tracks = [BUILTIN_IREB_TRACK, ...mapped];
      } else {
        tracks = mapped;
      }
    }
  } catch {
    tracks = [BUILTIN_IREB_TRACK];
  }

  if (!options.withStats) return tracks;

  const [allQuestions, attemptsRes, docsRes] = await Promise.all([
    cloudLoadAllSourceQuestions(supabase),
    supabase.from('user_attempts').select('question_codigo, is_correct'),
    supabase.from('knowledge_documents').select('id, track_id, doc_type'),
  ]);

  const attempts = (attemptsRes.data ?? []) as Array<{
    question_codigo: string;
    is_correct: boolean;
  }>;

  const docsCountByTrack = new Map<string, number>();
  const contentDocsCountByTrack = new Map<string, number>();
  for (const d of (docsRes.data ?? []) as Array<{ track_id: string; doc_type?: string }>) {
    docsCountByTrack.set(d.track_id, (docsCountByTrack.get(d.track_id) ?? 0) + 1);
    if (d.doc_type !== 'moc') {
      contentDocsCountByTrack.set(
        d.track_id,
        (contentDocsCountByTrack.get(d.track_id) ?? 0) + 1
      );
    }
  }

  const questionTrackMap = new Map<string, string>();
  const totalByTrack = new Map<string, number>();
  for (const q of allQuestions) {
    const tId = q.trackId || 'ireb-cpre-fl';
    questionTrackMap.set(q.codigo, tId);
    totalByTrack.set(tId, (totalByTrack.get(tId) ?? 0) + 1);
  }

  const answeredByTrack = new Map<string, Set<string>>();
  const attemptCountsByTrack = new Map<string, { total: number; correct: number }>();
  for (const a of attempts) {
    const tId = questionTrackMap.get(a.question_codigo) ?? 'ireb-cpre-fl';
    const set = answeredByTrack.get(tId) ?? new Set<string>();
    set.add(a.question_codigo);
    answeredByTrack.set(tId, set);

    const cur = attemptCountsByTrack.get(tId) ?? { total: 0, correct: 0 };
    cur.total += 1;
    if (a.is_correct) cur.correct += 1;
    attemptCountsByTrack.set(tId, cur);
  }

  return tracks.map((t) => {
    const att = attemptCountsByTrack.get(t.id);
    const contentCount = contentDocsCountByTrack.get(t.id) ?? 0;
    return {
      ...t,
      stats: {
        totalQuestions: totalByTrack.get(t.id) ?? 0,
        answeredUnique: answeredByTrack.get(t.id)?.size ?? 0,
        accuracyPercent:
          att && att.total > 0 ? Number(((att.correct / att.total) * 100).toFixed(1)) : null,
        notesCount: docsCountByTrack.get(t.id) ?? 0,
        hasKnowledgeBase: t.id === 'ireb-cpre-fl' || contentCount > 0,
      },
    };
  });
}

export async function cloudTrackHasKnowledgeBase(
  supabase: SupabaseClient,
  userId: string,
  trackId: string
): Promise<{ hasBase: boolean; contentNotesCount: number }> {
  if (!trackId || trackId === 'ireb-cpre-fl') {
    return { hasBase: true, contentNotesCount: 18 };
  }
  try {
    const { count, error } = await supabase
      .from('knowledge_documents')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('track_id', trackId)
      .neq('doc_type', 'moc');

    if (error) return { hasBase: false, contentNotesCount: 0 };
    const n = Number(count ?? 0);
    return { hasBase: n > 0, contentNotesCount: n };
  } catch {
    return { hasBase: false, contentNotesCount: 0 };
  }
}

export async function cloudGetTrackById(
  supabase: SupabaseClient,
  trackId?: string | null
): Promise<StudyTrack> {
  if (!trackId || trackId === 'all' || trackId === 'ireb-cpre-fl') {
    return BUILTIN_IREB_TRACK;
  }
  const tracks = await cloudListTracks(supabase);
  return tracks.find((t) => t.id === trackId) ?? BUILTIN_IREB_TRACK;
}

export async function cloudCreateTrack(
  supabase: SupabaseClient,
  userId: string,
  input: {
    title: string;
    category: TrackCategory;
    description?: string;
    accentColor?: string;
    icon?: string;
    tutorPersona?: string;
    examRules?: string;
    topics?: string[];
  }
): Promise<StudyTrack> {
  const baseSlug = sanitizeSegmentFallback(input.title);
  const uniqueSuffix = crypto.randomBytes(2).toString('hex');
  const id = `${baseSlug}-${uniqueSuffix}`;
  const slug = id;
  const vaultFolder = `10-Trilhas/${slug}`;
  const now = new Date().toISOString();

  const payload = {
    id,
    user_id: userId,
    slug,
    title: input.title.trim(),
    category: input.category,
    description: (input.description ?? '').trim(),
    accent_color: input.accentColor ?? '#0f766e',
    icon: input.icon ?? 'Compass',
    vault_folder: vaultFolder,
    tutor_persona:
      (input.tutorPersona ?? '').trim() ||
      `Mentor especialista em ${input.title.trim()}, didático, direto e focado em aprovação e domínio prático.`,
    exam_rules:
      (input.examRules ?? '').trim() ||
      `Avaliação objetiva rigorosa sobre ${input.title.trim()}.`,
    is_builtin: false,
    created_at: now,
    updated_at: now,
  };

  const { data, error } = await supabase
    .from('study_tracks')
    .insert(payload)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Erro ao criar trilha de estudos.');
  }

  const topicNames = (input.topics ?? [])
    .map((t) => t.trim())
    .filter(Boolean);
  const finalTopics = topicNames.length > 0 ? topicNames : ['Fundamentos', 'Prática & Revisão'];

  const topicRows = finalTopics.map((name, idx) => ({
    id: `${id}--${sanitizeSegmentFallback(name)}-${idx + 1}`,
    track_id: id,
    user_id: userId,
    name,
    slug: `${slug}-${sanitizeSegmentFallback(name)}-${idx + 1}`,
    description: '',
    sort_order: idx + 1,
  }));

  await supabase.from('track_topics').insert(topicRows);

  const track = mapTrackRow(data as Record<string, unknown>);
  ensureTrackVaultScaffold({
    id: track.id,
    slug: track.slug,
    title: track.title,
    category: track.category,
    description: track.description,
    vaultFolder: track.vaultFolder,
  });

  return track;
}

export async function cloudUpdateTrack(
  supabase: SupabaseClient,
  trackId: string,
  patch: Partial<{
    title: string;
    category: TrackCategory;
    description: string;
    accentColor: string;
    icon: string;
    tutorPersona: string;
    examRules: string;
  }>
): Promise<StudyTrack> {
  if (trackId === 'ireb-cpre-fl') {
    throw new Error('A trilha built-in IREB CPRE-FL não pode ser removida ou renomeada.');
  }
  const updateBody: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) updateBody.title = patch.title.trim();
  if (patch.category !== undefined) updateBody.category = patch.category;
  if (patch.description !== undefined) updateBody.description = patch.description;
  if (patch.accentColor !== undefined) updateBody.accent_color = patch.accentColor;
  if (patch.icon !== undefined) updateBody.icon = patch.icon;
  if (patch.tutorPersona !== undefined) updateBody.tutor_persona = patch.tutorPersona;
  if (patch.examRules !== undefined) updateBody.exam_rules = patch.examRules;

  const { data, error } = await supabase
    .from('study_tracks')
    .update(updateBody)
    .eq('id', trackId)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Erro ao atualizar trilha.');
  return mapTrackRow(data as Record<string, unknown>);
}

export async function cloudDeleteTrack(supabase: SupabaseClient, trackId: string): Promise<void> {
  if (trackId === 'ireb-cpre-fl') {
    throw new Error('A trilha built-in IREB CPRE-FL não pode ser excluída.');
  }
  const { error } = await supabase.from('study_tracks').delete().eq('id', trackId);
  if (error) throw new Error(error.message);
}

export async function cloudListTopicsForTrack(
  supabase: SupabaseClient,
  trackId?: string | null
): Promise<Topic[]> {
  const staticTopics = getStaticTopics();
  let customTopics: Topic[] = [];

  try {
    let query = supabase
      .from('track_topics')
      .select('*')
      .order('sort_order', { ascending: true });
    if (trackId && trackId !== 'all') {
      query = query.eq('track_id', trackId);
    }
    const { data, error } = await query;
    if (!error && Array.isArray(data)) {
      customTopics = data.map((r) => ({
        id: String(r.id),
        trackId: String(r.track_id),
        name: String(r.name),
        slug: String(r.slug),
        description: String(r.description ?? ''),
        sortOrder: Number(r.sort_order ?? 0),
      }));
    }
  } catch {
    customTopics = [];
  }

  if (!trackId || trackId === 'all') {
    return [...staticTopics, ...customTopics];
  }
  if (trackId === 'ireb-cpre-fl') {
    return [...staticTopics, ...customTopics];
  }
  return customTopics;
}

export async function cloudLoadAllSourceQuestions(
  supabase: SupabaseClient,
  trackId?: string | null
): Promise<SourceQuestion[]> {
  const staticQuestions =
    !trackId || trackId === 'all' || trackId === 'ireb-cpre-fl'
      ? loadStaticSourceQuestions()
      : [];

  let dynamicQuestions: SourceQuestion[] = [];
  try {
    let query = supabase
      .from('track_questions')
      .select('*')
      .order('numero', { ascending: true });
    if (trackId && trackId !== 'all') {
      query = query.eq('track_id', trackId);
    }
    const { data, error } = await query;
    if (!error && Array.isArray(data)) {
      dynamicQuestions = data.map((r) => ({
        numero: Number(r.numero),
        codigo: String(r.codigo),
        trackId: String(r.track_id),
        sourceOrigin: (r.source_origin as SourceQuestion['sourceOrigin']) ?? 'manual',
        topicId: r.topic_id ? String(r.topic_id) : null,
        enunciado: String(r.enunciado),
        tipo: (r.tipo as QuestionType) === 'multipla' ? 'multipla' : 'unica',
        quantidade_respostas: String(r.quantidade_respostas ?? '1 resposta'),
        alternativas: (r.alternativas as Record<string, string>) ?? {},
        resposta_correta: r.resposta_correta as string | string[],
        explicacao: String(r.explicacao ?? ''),
        imagem: r.imagem ? String(r.imagem) : null,
        print: r.print ? String(r.print) : null,
        managedImageUrl: null,
        imageMissing: false,
        adminMinSelections: null,
        adminMaxSelections: null,
      }));
    }
  } catch {
    dynamicQuestions = [];
  }

  return [...staticQuestions, ...dynamicQuestions];
}

export async function cloudCreateTrackQuestions(
  supabase: SupabaseClient,
  userId: string,
  trackId: string,
  items: Array<{
    codigo?: string;
    enunciado: string;
    tipo: QuestionType;
    alternativas: Record<string, string>;
    respostaCorreta: string | string[];
    explicacao?: string;
    topicId?: string | null;
    sourceOrigin?: 'manual' | 'import_json' | 'ai_generated' | 'obsidian';
    sourceDocId?: string | null;
  }>
): Promise<SourceQuestion[]> {
  if (items.length === 0) return [];

  const existing = await cloudLoadAllSourceQuestions(supabase, trackId);
  let nextNum = existing.reduce((max, q) => Math.max(max, q.numero), 0) + 1;
  const now = new Date().toISOString();
  const prefix = trackId.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'TRK';

  const rows = items.map((item) => {
    const numero = nextNum++;
    const codigo =
      item.codigo?.trim() ||
      `${prefix}-${String(numero).padStart(3, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const ansArray = Array.isArray(item.respostaCorreta)
      ? item.respostaCorreta
      : [item.respostaCorreta];
    const quantidadeRespostas =
      item.tipo === 'multipla'
        ? `${ansArray.length} respostas`
        : '1 resposta';

    return {
      codigo,
      track_id: trackId,
      user_id: userId,
      numero,
      enunciado: item.enunciado.trim(),
      tipo: item.tipo,
      quantidade_respostas: quantidadeRespostas,
      alternativas: item.alternativas,
      resposta_correta: item.tipo === 'multipla' ? ansArray : ansArray[0] ?? 'A',
      explicacao: (item.explicacao ?? '').trim(),
      topic_id: item.topicId ?? null,
      source_origin: item.sourceOrigin ?? 'manual',
      source_doc_id: item.sourceDocId ?? null,
      created_at: now,
      updated_at: now,
    };
  });

  const allSaved: Array<Record<string, unknown>> = [];
  for (let i = 0; i < rows.length; i += 100) {
    const chunk = rows.slice(i, i + 100);
    const { data, error } = await supabase
      .from('track_questions')
      .upsert(chunk, { onConflict: 'codigo' })
      .select('*');
    if (error) throw new Error(error.message);
    if (Array.isArray(data)) allSaved.push(...(data as Array<Record<string, unknown>>));
  }

  return allSaved.map((r) => ({
    numero: Number(r.numero),
    codigo: String(r.codigo),
    trackId: String(r.track_id),
    sourceOrigin: (r.source_origin as SourceQuestion['sourceOrigin']) ?? 'manual',
    topicId: r.topic_id ? String(r.topic_id) : null,
    enunciado: String(r.enunciado),
    tipo: (r.tipo as QuestionType) === 'multipla' ? 'multipla' : 'unica',
    quantidade_respostas: String(r.quantidade_respostas ?? '1 resposta'),
    alternativas: (r.alternativas as Record<string, string>) ?? {},
    resposta_correta: r.resposta_correta as string | string[],
    explicacao: String(r.explicacao ?? ''),
    imagem: null,
    print: null,
    managedImageUrl: null,
    imageMissing: false,
    adminMinSelections: null,
    adminMaxSelections: null,
  }));
}

export async function cloudDeleteTrackQuestion(
  supabase: SupabaseClient,
  codigo: string
): Promise<void> {
  const { error } = await supabase.from('track_questions').delete().eq('codigo', codigo);
  if (error) throw new Error(error.message);
}

export async function cloudGetAppSettings(supabase: SupabaseClient): Promise<AppSettings> {
  const { data } = await supabase.from('user_settings').select('settings').maybeSingle();
  if (!data?.settings) return DEFAULT_APP_SETTINGS;
  return {
    ...DEFAULT_APP_SETTINGS,
    ...(data.settings as Partial<AppSettings>),
  };
}

export async function cloudUpdateAppSettings(
  supabase: SupabaseClient,
  userId: string,
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  const current = await cloudGetAppSettings(supabase);
  const merged: AppSettings = { ...current, ...patch };
  const { error } = await supabase.from('user_settings').upsert({
    user_id: userId,
    settings: merged,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
  return merged;
}

export interface CloudQuestionFilterParams {
  trackId?: string;
  search?: string;
  tipo?: QuestionType | 'all';
  status?: 'all' | 'answered' | 'unanswered' | 'correct' | 'incorrect' | 'error_review';
  favoritesOnly?: boolean;
  withImageOnly?: boolean;
  topicId?: string;
}

export async function cloudListQuestionsWithProgress(
  supabase: SupabaseClient,
  filters: CloudQuestionFilterParams = {}
): Promise<QuestionWithProgress[]> {
  const [sourceQuestions, allTopics] = await Promise.all([
    cloudLoadAllSourceQuestions(supabase, filters.trackId),
    cloudListTopicsForTrack(supabase, filters.trackId),
  ]);
  const topicNameById = new Map(allTopics.map((t) => [t.id, t.name]));

  const [settings, attemptsRes, favsRes, notesRes, srRes, topicsRes] = await Promise.all([
    cloudGetAppSettings(supabase),
    supabase
      .from('user_attempts')
      .select('id, question_codigo, selected_answers, is_correct, time_spent_ms, created_at')
      .order('id', { ascending: true }),
    supabase.from('user_favorites').select('question_codigo'),
    supabase.from('user_notes').select('question_codigo'),
    supabase.from('user_spaced_repetition').select('*'),
    supabase.from('user_question_topics').select('question_codigo, topic_id'),
  ]);

  const attempts = (attemptsRes.data ?? []) as Array<{
    id: number;
    question_codigo: string;
    selected_answers: string[];
    is_correct: boolean;
    time_spent_ms: number;
    created_at: string;
  }>;

  const statsMap = new Map<
    string,
    {
      attemptsCount: number;
      correctCount: number;
      wrongCount: number;
      timeSum: number;
      timedCount: number;
      lastAttemptAt: string | null;
      lastSelectedAnswers: string[] | null;
      lastIsCorrect: boolean | null;
    }
  >();

  for (const a of attempts) {
    const cur = statsMap.get(a.question_codigo) ?? {
      attemptsCount: 0,
      correctCount: 0,
      wrongCount: 0,
      timeSum: 0,
      timedCount: 0,
      lastAttemptAt: null,
      lastSelectedAnswers: null,
      lastIsCorrect: null,
    };
    cur.attemptsCount += 1;
    if (a.is_correct) cur.correctCount += 1;
    else cur.wrongCount += 1;
    if (a.time_spent_ms > 0) {
      cur.timeSum += a.time_spent_ms;
      cur.timedCount += 1;
    }
    cur.lastAttemptAt = a.created_at;
    cur.lastSelectedAnswers = Array.isArray(a.selected_answers) ? a.selected_answers : [];
    cur.lastIsCorrect = Boolean(a.is_correct);
    statsMap.set(a.question_codigo, cur);
  }

  const favSet = new Set(
    (favsRes.data ?? []).map((r: { question_codigo: string }) => r.question_codigo)
  );

  const notesCountMap = new Map<string, number>();
  for (const n of (notesRes.data ?? []) as Array<{ question_codigo: string }>) {
    notesCountMap.set(n.question_codigo, (notesCountMap.get(n.question_codigo) ?? 0) + 1);
  }

  const srMap = new Map<string, SpacedRepetitionRecord>();
  for (const r of (srRes.data ?? []) as Array<{
    question_codigo: string;
    difficulty: DifficultyRating;
    ease_factor: number;
    interval_days: number;
    repetitions: number;
    consecutive_correct: number;
    last_reviewed_at: string | null;
    next_review_at: string | null;
  }>) {
    srMap.set(r.question_codigo, {
      questionCodigo: r.question_codigo,
      difficulty: r.difficulty,
      easeFactor: r.ease_factor,
      intervalDays: r.interval_days,
      repetitions: r.repetitions,
      consecutiveCorrect: r.consecutive_correct,
      lastReviewedAt: r.last_reviewed_at,
      nextReviewAt: r.next_review_at,
    });
  }

  const customTopicMap = new Map<string, string>();
  for (const t of (topicsRes.data ?? []) as Array<{ question_codigo: string; topic_id: string }>) {
    customTopicMap.set(t.question_codigo, t.topic_id);
  }

  let results: QuestionWithProgress[] = sourceQuestions.map((base) => {
    const stat = statsMap.get(base.codigo);
    const sr = srMap.get(base.codigo) ?? null;
    const topicId =
      customTopicMap.get(base.codigo) ??
      base.topicId ??
      DEFAULT_QUESTION_TOPIC_MAP[base.codigo] ??
      null;
    const topicName = topicId ? topicNameById.get(topicId) ?? null : null;

    const wrongCount = stat?.wrongCount ?? 0;
    const consecutiveCorrect = sr?.consecutiveCorrect ?? (stat?.lastIsCorrect ? 1 : 0);
    const needsErrorReview =
      wrongCount > 0 && consecutiveCorrect < settings.errorReviewRequiredStreak;

    return {
      ...base,
      progress: {
        attemptsCount: stat?.attemptsCount ?? 0,
        correctCount: stat?.correctCount ?? 0,
        wrongCount,
        lastAttemptAt: stat?.lastAttemptAt ?? null,
        lastSelectedAnswers: stat?.lastSelectedAnswers ?? null,
        lastIsCorrect: stat?.lastIsCorrect ?? null,
        avgTimeMs: stat && stat.timedCount > 0 ? Math.round(stat.timeSum / stat.timedCount) : null,
        isFavorite: favSet.has(base.codigo),
        notesCount: notesCountMap.get(base.codigo) ?? 0,
        needsErrorReview,
        spacedRepetition: sr,
        topicId,
        topicName,
      },
    };
  });

  if (filters.tipo && filters.tipo !== 'all') {
    results = results.filter((q) => q.tipo === filters.tipo);
  }
  if (filters.favoritesOnly) {
    results = results.filter((q) => q.progress.isFavorite);
  }
  if (filters.withImageOnly) {
    results = results.filter((q) => Boolean(q.imagem || q.managedImageUrl));
  }
  if (filters.topicId && filters.topicId !== 'all') {
    results = results.filter((q) => q.progress.topicId === filters.topicId);
  }
  if (filters.status && filters.status !== 'all') {
    switch (filters.status) {
      case 'answered':
        results = results.filter((q) => q.progress.attemptsCount > 0);
        break;
      case 'unanswered':
        results = results.filter((q) => q.progress.attemptsCount === 0);
        break;
      case 'correct':
        results = results.filter((q) => q.progress.lastIsCorrect === true);
        break;
      case 'incorrect':
        results = results.filter((q) => q.progress.lastIsCorrect === false);
        break;
      case 'error_review':
        results = results.filter((q) => q.progress.needsErrorReview);
        break;
    }
  }
  if (filters.search && filters.search.trim().length > 0) {
    const term = filters.search.trim().toLowerCase();
    results = results.filter((q) => {
      const altText = Object.values(q.alternativas).join(' ').toLowerCase();
      return (
        q.enunciado.toLowerCase().includes(term) ||
        q.codigo.toLowerCase().includes(term) ||
        String(q.numero) === term ||
        `#${q.numero}` === term ||
        altText.includes(term) ||
        q.explicacao.toLowerCase().includes(term)
      );
    });
  }

  return results;
}

export async function cloudGetQuestionDetail(supabase: SupabaseClient, codigo: string): Promise<{
  question: QuestionWithProgress;
  notes: NoteRecord[];
  attempts: AttemptRecord[];
  aiExplanation: AIExplanationWithTrace | null;
} | null> {
  const all = await cloudListQuestionsWithProgress(supabase);
  const question = all.find((q) => q.codigo === codigo);
  if (!question) return null;

  const [notesRes, attemptsRes, aiRes] = await Promise.all([
    supabase
      .from('user_notes')
      .select('id, question_codigo, content, created_at, updated_at')
      .eq('question_codigo', codigo)
      .order('updated_at', { ascending: false }),
    supabase
      .from('user_attempts')
      .select('id, question_codigo, mode, exam_session_id, selected_answers, is_correct, time_spent_ms, created_at')
      .eq('question_codigo', codigo)
      .order('id', { ascending: false })
      .limit(30),
    supabase
      .from('user_ai_explanations')
      .select('*')
      .eq('question_codigo', codigo)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const notes: NoteRecord[] = (notesRes.data ?? []).map((n) => ({
    id: Number(n.id),
    questionCodigo: String(n.question_codigo),
    content: String(n.content),
    createdAt: String(n.created_at),
    updatedAt: String(n.updated_at),
  }));

  const attempts: AttemptRecord[] = (attemptsRes.data ?? []).map((a) => ({
    id: Number(a.id),
    questionCodigo: String(a.question_codigo),
    mode: a.mode as 'study' | 'exam' | 'review',
    examSessionId: a.exam_session_id ? String(a.exam_session_id) : null,
    selectedAnswers: Array.isArray(a.selected_answers) ? (a.selected_answers as string[]) : [],
    isCorrect: Boolean(a.is_correct),
    timeSpentMs: Number(a.time_spent_ms ?? 0),
    createdAt: String(a.created_at),
  }));

  const aiRow = aiRes.data;
  let aiExplanation: AIExplanationWithTrace | null = null;
  if (aiRow) {
    const baseRecord: AIExplanationRecord = {
      id: Number(aiRow.id),
      questionCodigo: String(aiRow.question_codigo),
      provider: String(aiRow.provider),
      conceptSummary: String(aiRow.concept_summary),
      distractorsAnalysis: String(aiRow.distractors_analysis),
      memoryTip: String(aiRow.memory_tip),
      practicalExample: String(aiRow.practical_example),
      createdAt: String(aiRow.created_at),
    };
    const storedCheck = validateA2UISurface(aiRow.a2ui_messages);
    let a2uiMessages = storedCheck.valid ? storedCheck.messages : undefined;
    if (!a2uiMessages) {
      const track = await cloudGetTrackById(supabase, question.trackId ?? 'ireb-cpre-fl');
      a2uiMessages = buildTutorA2UISurface({
        question: {
          codigo: question.codigo,
          enunciado: question.enunciado,
          alternativas: question.alternativas,
          resposta_correta: question.resposta_correta,
          explicacao: question.explicacao,
          topicName: question.progress.topicName,
        },
        track: {
          id: track.id,
          title: track.title,
          slug: track.slug,
        },
        explanation: {
          conceptSummary: baseRecord.conceptSummary,
          distractorsAnalysis: baseRecord.distractorsAnalysis,
          memoryTip: baseRecord.memoryTip,
          practicalExample: baseRecord.practicalExample,
        },
      });
    }
    aiExplanation = {
      ...baseRecord,
      a2uiMessages,
    };
  }

  return { question, notes, attempts, aiExplanation };
}

export async function cloudRecordStudyAttempt(
  supabase: SupabaseClient,
  userId: string,
  params: {
    questionCodigo: string;
    selectedAnswers: string[];
    mode?: 'study' | 'review';
    timeSpentMs?: number;
    difficulty?: DifficultyRating;
  }
) {
  const source = loadStaticSourceQuestions().find((q) => q.codigo === params.questionCodigo);
  if (!source) throw new Error(`Questão ${params.questionCodigo} não encontrada.`);

  const evalResult = evaluateAnswer(params.selectedAnswers, source.resposta_correta);
  const now = new Date().toISOString();
  const mode = params.mode ?? 'study';
  const timeSpentMs = Math.max(0, Math.round(params.timeSpentMs ?? 0));

  const { data: insertedAttempt, error: attemptErr } = await supabase
    .from('user_attempts')
    .insert({
      user_id: userId,
      question_codigo: params.questionCodigo,
      mode,
      exam_session_id: null,
      selected_answers: evalResult.normalizedSelected,
      is_correct: evalResult.isCorrect,
      time_spent_ms: timeSpentMs,
      created_at: now,
    })
    .select('id')
    .single();

  if (attemptErr) throw new Error(attemptErr.message);

  const { data: prevSr } = await supabase
    .from('user_spaced_repetition')
    .select('*')
    .eq('question_codigo', params.questionCodigo)
    .maybeSingle();

  const effectiveDifficulty: DifficultyRating =
    params.difficulty ?? (evalResult.isCorrect ? (prevSr?.difficulty as DifficultyRating) ?? 3 : 4);

  const nextSr = computeNextSpacedReview({
    isCorrect: evalResult.isCorrect,
    difficulty: effectiveDifficulty,
    previousEaseFactor: prevSr?.ease_factor,
    previousIntervalDays: prevSr?.interval_days,
    previousRepetitions: prevSr?.repetitions,
    previousConsecutiveCorrect: prevSr?.consecutive_correct,
  });

  await supabase.from('user_spaced_repetition').upsert({
    user_id: userId,
    question_codigo: params.questionCodigo,
    difficulty: effectiveDifficulty,
    ease_factor: nextSr.easeFactor,
    interval_days: nextSr.intervalDays,
    repetitions: nextSr.repetitions,
    consecutive_correct: nextSr.consecutiveCorrect,
    last_reviewed_at: now,
    next_review_at: nextSr.nextReviewAt,
  });

  return {
    attempt: {
      id: Number(insertedAttempt.id),
      questionCodigo: params.questionCodigo,
      mode,
      examSessionId: null,
      selectedAnswers: evalResult.normalizedSelected,
      isCorrect: evalResult.isCorrect,
      timeSpentMs,
      createdAt: now,
    } satisfies AttemptRecord,
    isCorrect: evalResult.isCorrect,
    correctAnswers: evalResult.normalizedCorrect,
    originalExplanation: source.explicacao,
    spacedRepetition: {
      questionCodigo: params.questionCodigo,
      difficulty: effectiveDifficulty,
      easeFactor: nextSr.easeFactor,
      intervalDays: nextSr.intervalDays,
      repetitions: nextSr.repetitions,
      consecutiveCorrect: nextSr.consecutiveCorrect,
      lastReviewedAt: now,
      nextReviewAt: nextSr.nextReviewAt,
    } satisfies SpacedRepetitionRecord,
  };
}

export async function cloudUpdateSpacedDifficulty(
  supabase: SupabaseClient,
  userId: string,
  questionCodigo: string,
  difficulty: DifficultyRating
): Promise<SpacedRepetitionRecord> {
  const [{ data: prevSr }, { data: lastAttempt }] = await Promise.all([
    supabase
      .from('user_spaced_repetition')
      .select('*')
      .eq('question_codigo', questionCodigo)
      .maybeSingle(),
    supabase
      .from('user_attempts')
      .select('is_correct')
      .eq('question_codigo', questionCodigo)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const isCorrect = lastAttempt ? Boolean(lastAttempt.is_correct) : true;
  const nextSr = computeNextSpacedReview({
    isCorrect,
    difficulty,
    previousEaseFactor: prevSr?.ease_factor,
    previousIntervalDays: prevSr?.interval_days,
    previousRepetitions: prevSr?.repetitions,
    previousConsecutiveCorrect: prevSr?.consecutive_correct,
  });
  const now = new Date().toISOString();
  const consecutiveCorrect = prevSr?.consecutive_correct ?? nextSr.consecutiveCorrect;

  await supabase.from('user_spaced_repetition').upsert({
    user_id: userId,
    question_codigo: questionCodigo,
    difficulty,
    ease_factor: nextSr.easeFactor,
    interval_days: nextSr.intervalDays,
    repetitions: nextSr.repetitions,
    consecutive_correct: consecutiveCorrect,
    last_reviewed_at: now,
    next_review_at: nextSr.nextReviewAt,
  });

  return {
    questionCodigo,
    difficulty,
    easeFactor: nextSr.easeFactor,
    intervalDays: nextSr.intervalDays,
    repetitions: nextSr.repetitions,
    consecutiveCorrect,
    lastReviewedAt: now,
    nextReviewAt: nextSr.nextReviewAt,
  };
}

export async function cloudToggleFavorite(
  supabase: SupabaseClient,
  userId: string,
  questionCodigo: string
): Promise<boolean> {
  const { data: existing } = await supabase
    .from('user_favorites')
    .select('question_codigo')
    .eq('question_codigo', questionCodigo)
    .maybeSingle();

  if (existing) {
    await supabase.from('user_favorites').delete().eq('question_codigo', questionCodigo);
    return false;
  }

  await supabase.from('user_favorites').insert({
    user_id: userId,
    question_codigo: questionCodigo,
    created_at: new Date().toISOString(),
  });
  return true;
}

export async function cloudCreateNote(
  supabase: SupabaseClient,
  userId: string,
  questionCodigo: string,
  content: string
): Promise<NoteRecord> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('user_notes')
    .insert({
      user_id: userId,
      question_codigo: questionCodigo,
      content: content.trim(),
      created_at: now,
      updated_at: now,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return {
    id: Number(data.id),
    questionCodigo: String(data.question_codigo),
    content: String(data.content),
    createdAt: String(data.created_at),
    updatedAt: String(data.updated_at),
  };
}

export async function cloudUpdateNote(
  supabase: SupabaseClient,
  noteId: number,
  content: string
): Promise<NoteRecord | null> {
  const now = new Date().toISOString();
  const { data } = await supabase
    .from('user_notes')
    .update({ content: content.trim(), updated_at: now })
    .eq('id', noteId)
    .select('*')
    .maybeSingle();
  if (!data) return null;
  return {
    id: Number(data.id),
    questionCodigo: String(data.question_codigo),
    content: String(data.content),
    createdAt: String(data.created_at),
    updatedAt: String(data.updated_at),
  };
}

export async function cloudDeleteNote(supabase: SupabaseClient, noteId: number): Promise<boolean> {
  const { error } = await supabase.from('user_notes').delete().eq('id', noteId);
  return !error;
}

export async function cloudAssignQuestionTopic(
  supabase: SupabaseClient,
  userId: string,
  questionCodigo: string,
  topicId: string
): Promise<void> {
  await supabase.from('user_question_topics').upsert({
    user_id: userId,
    question_codigo: questionCodigo,
    topic_id: topicId,
    updated_at: new Date().toISOString(),
  });
}

// =====================================================================
// EXAMS (SIMULADOS)
// =====================================================================
function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function cloudListExamSessions(supabase: SupabaseClient): Promise<ExamSession[]> {
  const { data } = await supabase
    .from('user_exam_sessions')
    .select('*')
    .order('started_at', { ascending: false });

  return (data ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title),
    status: r.status as 'in_progress' | 'completed' | 'abandoned',
    config: r.config as ExamConfig,
    totalQuestions: Number(r.total_questions),
    answeredCount: Number(r.answered_count),
    correctCount: Number(r.correct_count),
    wrongCount: Number(r.wrong_count),
    unansweredCount: Number(r.unanswered_count),
    scorePercent: Number(r.score_percent),
    durationSeconds: Number(r.duration_seconds),
    startedAt: String(r.started_at),
    finishedAt: r.finished_at ? String(r.finished_at) : null,
    currentIndex: Number(r.current_index),
  }));
}

export async function cloudGetExamSessionDetail(
  supabase: SupabaseClient,
  examId: string,
  options: { hideAnswersIfInProgress?: boolean } = {}
): Promise<ExamSessionDetail | null> {
  const { data: row } = await supabase
    .from('user_exam_sessions')
    .select('*')
    .eq('id', examId)
    .maybeSingle();
  if (!row) return null;

  const { data: itemRows } = await supabase
    .from('user_exam_session_items')
    .select('*')
    .eq('exam_session_id', examId)
    .order('position', { ascending: true });

  const allSource = await cloudLoadAllSourceQuestions(supabase);
  const questionMap = new Map(allSource.map((q) => [q.codigo, q]));
  const shouldHide = Boolean(options.hideAnswersIfInProgress && row.status === 'in_progress');

  const items: (ExamSessionItem & { question: SourceQuestion })[] = (itemRows ?? [])
    .map((r) => {
      const q = questionMap.get(String(r.question_codigo));
      if (!q) return null;
      const safeQuestion: SourceQuestion = shouldHide
        ? { ...q, resposta_correta: q.tipo === 'multipla' ? [] : '', explicacao: '' }
        : q;
      return {
        id: Number(r.id),
        examSessionId: String(r.exam_session_id),
        position: Number(r.position),
        questionCodigo: String(r.question_codigo),
        selectedAnswers: Array.isArray(r.selected_answers) ? (r.selected_answers as string[]) : [],
        markedForReview: Boolean(r.marked_for_review),
        isCorrect: shouldHide ? null : r.is_correct === null ? null : Boolean(r.is_correct),
        timeSpentMs: Number(r.time_spent_ms ?? 0),
        question: safeQuestion,
      };
    })
    .filter((x): x is ExamSessionItem & { question: SourceQuestion } => x !== null);

  return {
    id: String(row.id),
    title: String(row.title),
    status: row.status as 'in_progress' | 'completed' | 'abandoned',
    config: row.config as ExamConfig,
    totalQuestions: Number(row.total_questions),
    answeredCount: Number(row.answered_count),
    correctCount: Number(row.correct_count),
    wrongCount: Number(row.wrong_count),
    unansweredCount: Number(row.unanswered_count),
    scorePercent: Number(row.score_percent),
    durationSeconds: Number(row.duration_seconds),
    startedAt: String(row.started_at),
    finishedAt: row.finished_at ? String(row.finished_at) : null,
    currentIndex: Number(row.current_index),
    items,
  };
}

export async function cloudCreateExamSession(
  supabase: SupabaseClient,
  userId: string,
  config: ExamConfig
): Promise<ExamSessionDetail> {
  const allQuestions = await cloudListQuestionsWithProgress(supabase, {
    trackId: config.trackId,
  });

  let pool = allQuestions.filter((q) => {
    if (q.tipo === 'unica' && !config.includeUnica) return false;
    if (q.tipo === 'multipla' && !config.includeMultipla) return false;
    if (!config.reuseAnswered && q.progress.attemptsCount > 0) return false;
    if (config.onlyFavorites && !q.progress.isFavorite) return false;
    if (config.topicIds && config.topicIds.length > 0) {
      if (!q.progress.topicId || !config.topicIds.includes(q.progress.topicId)) return false;
    }
    return true;
  });

  if (pool.length === 0) {
    throw new Error(
      'Nenhuma questão atende aos critérios selecionados para este simulado. Ajuste os filtros.'
    );
  }

  pool =
    config.selectionMode === 'random'
      ? shuffleArray(pool)
      : [...pool].sort((a, b) => a.numero - b.numero);

  const targetCount = Math.min(Math.max(1, config.questionCount), pool.length);
  const selectedQuestions = pool.slice(0, targetCount);
  const now = new Date().toISOString();
  const title =
    config.title?.trim() ||
    `Simulado ${config.trackId && config.trackId !== 'all' ? config.trackId.toUpperCase() : 'Cortex'} (${targetCount} ${targetCount === 1 ? 'questão' : 'questões'})`;

  const { data: sessionRow, error: sessionErr } = await supabase
    .from('user_exam_sessions')
    .insert({
      user_id: userId,
      title,
      status: 'in_progress',
      config,
      total_questions: targetCount,
      answered_count: 0,
      correct_count: 0,
      wrong_count: 0,
      unanswered_count: targetCount,
      score_percent: 0,
      duration_seconds: 0,
      started_at: now,
      finished_at: null,
      current_index: 0,
    })
    .select('id')
    .single();

  if (sessionErr || !sessionRow) throw new Error(sessionErr?.message || 'Erro ao criar simulado.');

  const itemsToInsert = selectedQuestions.map((q, idx) => ({
    user_id: userId,
    exam_session_id: sessionRow.id,
    position: idx + 1,
    question_codigo: q.codigo,
    selected_answers: [],
    marked_for_review: false,
    is_correct: null,
    time_spent_ms: 0,
  }));

  const { error: itemsErr } = await supabase.from('user_exam_session_items').insert(itemsToInsert);
  if (itemsErr) throw new Error(itemsErr.message);

  const detail = await cloudGetExamSessionDetail(supabase, String(sessionRow.id));
  if (!detail) throw new Error('Falha ao recuperar simulado criado.');
  return detail;
}

export async function cloudUpdateExamProgress(
  supabase: SupabaseClient,
  examId: string,
  payload: {
    questionCodigo?: string;
    selectedAnswers?: string[];
    markedForReview?: boolean;
    timeSpentMsDelta?: number;
    currentIndex?: number;
    durationSeconds?: number;
  }
): Promise<void> {
  const { data: session } = await supabase
    .from('user_exam_sessions')
    .select('status')
    .eq('id', examId)
    .maybeSingle();

  if (!session || session.status !== 'in_progress') {
    throw new Error('Simulado não está em andamento.');
  }

  if (payload.questionCodigo) {
    const patch: Record<string, unknown> = {};
    if (payload.selectedAnswers !== undefined) patch.selected_answers = payload.selectedAnswers;
    if (payload.markedForReview !== undefined) patch.marked_for_review = payload.markedForReview;
    if (payload.timeSpentMsDelta && payload.timeSpentMsDelta > 0) {
      const { data: curItem } = await supabase
        .from('user_exam_session_items')
        .select('time_spent_ms')
        .eq('exam_session_id', examId)
        .eq('question_codigo', payload.questionCodigo)
        .maybeSingle();
      patch.time_spent_ms = Number(curItem?.time_spent_ms ?? 0) + Math.round(payload.timeSpentMsDelta);
    }
    if (Object.keys(patch).length > 0) {
      await supabase
        .from('user_exam_session_items')
        .update(patch)
        .eq('exam_session_id', examId)
        .eq('question_codigo', payload.questionCodigo);
    }
  }

  const { data: allItems } = await supabase
    .from('user_exam_session_items')
    .select('selected_answers')
    .eq('exam_session_id', examId);

  const total = (allItems ?? []).length;
  const answered = (allItems ?? []).filter(
    (i) => Array.isArray(i.selected_answers) && i.selected_answers.length > 0
  ).length;

  const sessionPatch: Record<string, unknown> = {
    answered_count: answered,
    unanswered_count: total - answered,
  };
  if (payload.currentIndex !== undefined) sessionPatch.current_index = payload.currentIndex;
  if (payload.durationSeconds !== undefined) sessionPatch.duration_seconds = payload.durationSeconds;

  await supabase.from('user_exam_sessions').update(sessionPatch).eq('id', examId);
}

export async function cloudFinishExamSession(
  supabase: SupabaseClient,
  userId: string,
  examId: string,
  durationSeconds?: number
): Promise<ExamSessionDetail> {
  const { data: session } = await supabase
    .from('user_exam_sessions')
    .select('*')
    .eq('id', examId)
    .maybeSingle();
  if (!session) throw new Error('Simulado não encontrado.');

  if (session.status === 'completed') {
    const existing = await cloudGetExamSessionDetail(supabase, examId);
    if (!existing) throw new Error('Simulado não encontrado.');
    return existing;
  }

  const { data: items } = await supabase
    .from('user_exam_session_items')
    .select('*')
    .eq('exam_session_id', examId);

  const allSource = await cloudLoadAllSourceQuestions(supabase);
  const questionMap = new Map(allSource.map((q) => [q.codigo, q]));
  const now = new Date().toISOString();

  let answeredCount = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;

  for (const item of items ?? []) {
    const q = questionMap.get(String(item.question_codigo));
    if (!q) continue;
    const selected = Array.isArray(item.selected_answers) ? (item.selected_answers as string[]) : [];

    if (selected.length === 0) {
      unansweredCount += 1;
      await supabase.from('user_exam_session_items').update({ is_correct: false }).eq('id', item.id);
      continue;
    }

    answeredCount += 1;
    const evalRes = evaluateAnswer(selected, q.resposta_correta);
    if (evalRes.isCorrect) correctCount += 1;
    else wrongCount += 1;

    await supabase
      .from('user_exam_session_items')
      .update({ is_correct: evalRes.isCorrect })
      .eq('id', item.id);

    await supabase.from('user_attempts').insert({
      user_id: userId,
      question_codigo: q.codigo,
      mode: 'exam',
      exam_session_id: examId,
      selected_answers: evalRes.normalizedSelected,
      is_correct: evalRes.isCorrect,
      time_spent_ms: Number(item.time_spent_ms ?? 0),
      created_at: now,
    });

    const { data: prevSr } = await supabase
      .from('user_spaced_repetition')
      .select('*')
      .eq('question_codigo', q.codigo)
      .maybeSingle();

    const nextSr = computeNextSpacedReview({
      isCorrect: evalRes.isCorrect,
      difficulty: (prevSr?.difficulty as DifficultyRating) ?? (evalRes.isCorrect ? 3 : 4),
      previousEaseFactor: prevSr?.ease_factor,
      previousIntervalDays: prevSr?.interval_days,
      previousRepetitions: prevSr?.repetitions,
      previousConsecutiveCorrect: prevSr?.consecutive_correct,
    });

    await supabase.from('user_spaced_repetition').upsert({
      user_id: userId,
      question_codigo: q.codigo,
      difficulty: (prevSr?.difficulty as DifficultyRating) ?? (evalRes.isCorrect ? 3 : 4),
      ease_factor: nextSr.easeFactor,
      interval_days: nextSr.intervalDays,
      repetitions: nextSr.repetitions,
      consecutive_correct: nextSr.consecutiveCorrect,
      last_reviewed_at: now,
      next_review_at: nextSr.nextReviewAt,
    });
  }

  const total = (items ?? []).length;
  const scorePercent = total > 0 ? Number(((correctCount / total) * 100).toFixed(1)) : 0;

  await supabase
    .from('user_exam_sessions')
    .update({
      status: 'completed',
      answered_count: answeredCount,
      correct_count: correctCount,
      wrong_count: wrongCount,
      unanswered_count: unansweredCount,
      score_percent: scorePercent,
      duration_seconds: durationSeconds ?? Number(session.duration_seconds ?? 0),
      finished_at: now,
    })
    .eq('id', examId);

  const finished = await cloudGetExamSessionDetail(supabase, examId);
  if (!finished) throw new Error('Falha ao carregar resultado do simulado.');
  return finished;
}

// =====================================================================
// ANALYTICS & DASHBOARD
// =====================================================================
function computeStudyStreak(datesIso: string[]): number {
  if (datesIso.length === 0) return 0;
  const formatDay = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const uniqueDays = Array.from(new Set(datesIso.map((iso) => formatDay(new Date(iso)))))
    .sort()
    .reverse();

  if (uniqueDays.length === 0) return 0;
  const today = new Date();
  const todayStr = formatDay(today);
  const yesterdayStr = formatDay(new Date(today.getTime() - 86400000));
  if (uniqueDays[0] !== todayStr && uniqueDays[0] !== yesterdayStr) return 0;

  let streak = 1;
  let current = new Date(`${uniqueDays[0]}T12:00:00`);
  for (let i = 1; i < uniqueDays.length; i++) {
    const prevExpected = new Date(current.getTime() - 86400000);
    if (uniqueDays[i] === formatDay(prevExpected)) {
      streak += 1;
      current = prevExpected;
    } else {
      break;
    }
  }
  return streak;
}

export async function cloudGetTopicPerformances(
  supabase: SupabaseClient,
  periodDays?: number | null,
  trackId?: string | null
): Promise<TopicPerformance[]> {
  const [settings, questions, topics] = await Promise.all([
    cloudGetAppSettings(supabase),
    cloudListQuestionsWithProgress(supabase, { trackId: trackId ?? undefined }),
    cloudListTopicsForTrack(supabase, trackId ?? undefined),
  ]);

  const cutoffIso =
    periodDays && periodDays > 0
      ? new Date(Date.now() - periodDays * 86400000).toISOString()
      : null;

  let q = supabase
    .from('user_attempts')
    .select('question_codigo, is_correct, time_spent_ms, created_at')
    .order('id', { ascending: true });
  if (cutoffIso) q = q.gte('created_at', cutoffIso);
  const { data: attemptsData } = await q;

  const attempts = (attemptsData ?? []) as Array<{
    question_codigo: string;
    is_correct: boolean;
    time_spent_ms: number;
    created_at: string;
  }>;

  const questionTopicMap = new Map<string, string>();
  const topicQuestionCounts = new Map<string, number>();
  const topicErrorReviewCounts = new Map<string, number>();

  for (const item of questions) {
    if (item.progress.topicId) {
      questionTopicMap.set(item.codigo, item.progress.topicId);
      topicQuestionCounts.set(
        item.progress.topicId,
        (topicQuestionCounts.get(item.progress.topicId) ?? 0) + 1
      );
      if (item.progress.needsErrorReview) {
        topicErrorReviewCounts.set(
          item.progress.topicId,
          (topicErrorReviewCounts.get(item.progress.topicId) ?? 0) + 1
        );
      }
    }
  }

  return topics.map((topic) => {
    const topicAttempts = attempts.filter(
      (a) => questionTopicMap.get(a.question_codigo) === topic.id
    );
    const totalAttempts = topicAttempts.length;
    const correctAttempts = topicAttempts.filter((a) => a.is_correct).length;
    const wrongAttempts = totalAttempts - correctAttempts;
    const uniqueAnsweredQuestions = new Set(topicAttempts.map((a) => a.question_codigo)).size;
    const totalQuestionsInTopic = topicQuestionCounts.get(topic.id) ?? 0;

    const accuracyPercent =
      totalAttempts >= settings.minAnswersForTopicPercent
        ? Number(((correctAttempts / totalAttempts) * 100).toFixed(1))
        : null;

    const recentSlice = topicAttempts.slice(-5);
    const recentAccuracyPercent =
      recentSlice.length >= settings.minAnswersForTopicPercent
        ? Number(
            (
              (recentSlice.filter((a) => a.is_correct).length / recentSlice.length) *
              100
            ).toFixed(1)
          )
        : null;

    const timed = topicAttempts.filter((a) => a.time_spent_ms > 0);
    const avgTimeMs =
      timed.length > 0
        ? Math.round(timed.reduce((acc, a) => acc + a.time_spent_ms, 0) / timed.length)
        : null;

    const mastery = computeMasteryLevel({
      totalQuestionsInTopic,
      uniqueAnsweredQuestions,
      totalAttempts,
      accuracyPercent,
      recentAccuracyPercent,
      recurringErrorQuestions: topicErrorReviewCounts.get(topic.id) ?? 0,
    });

    return {
      topicId: topic.id,
      topicName: topic.name,
      totalQuestionsInTopic,
      uniqueAnsweredQuestions,
      totalAttempts,
      correctAttempts,
      wrongAttempts,
      accuracyPercent,
      avgTimeMs,
      masteryLevel: mastery.level,
      masteryReason: mastery.reason,
      recentAccuracyPercent,
    };
  });
}

export async function cloudGetDashboardAnalytics(
  supabase: SupabaseClient,
  trackId?: string | null
) {
  const activeTrack = trackId && trackId !== 'all' ? trackId : undefined;
  const [sourceQuestions, staticTopics] = await Promise.all([
    cloudLoadAllSourceQuestions(supabase, activeTrack),
    cloudListTopicsForTrack(supabase, activeTrack),
  ]);

  const validCodes = new Set(sourceQuestions.map((q) => q.codigo));

  // Uma única rodada paralela ao Supabase (6 queries mínimas, zero consultas duplicadas)
  const [settings, attemptsRes, favsRes, srRes, customTopicsRes, exams] = await Promise.all([
    cloudGetAppSettings(supabase),
    supabase
      .from('user_attempts')
      .select('id, question_codigo, is_correct, time_spent_ms, created_at')
      .order('id', { ascending: true }),
    supabase.from('user_favorites').select('question_codigo'),
    supabase
      .from('user_spaced_repetition')
      .select('question_codigo, consecutive_correct, next_review_at'),
    supabase.from('user_question_topics').select('question_codigo, topic_id'),
    cloudListExamSessions(supabase),
  ]);

  const allAttempts = (attemptsRes.data ?? []) as Array<{
    id: number;
    question_codigo: string;
    is_correct: boolean;
    time_spent_ms: number;
    created_at: string;
  }>;
  const attempts = activeTrack
    ? allAttempts.filter((a) => validCodes.has(a.question_codigo))
    : allAttempts;

  const filteredExamsList = activeTrack
    ? exams.filter((e) => (e.config?.trackId ?? 'ireb-cpre-fl') === activeTrack)
    : exams;

  const statsMap = new Map<
    string,
    { attemptsCount: number; wrongCount: number; lastIsCorrect: boolean | null }
  >();
  for (const a of attempts) {
    const cur = statsMap.get(a.question_codigo) ?? {
      attemptsCount: 0,
      wrongCount: 0,
      lastIsCorrect: null,
    };
    cur.attemptsCount += 1;
    if (!a.is_correct) cur.wrongCount += 1;
    cur.lastIsCorrect = Boolean(a.is_correct);
    statsMap.set(a.question_codigo, cur);
  }

  const favSet = new Set(
    (favsRes.data ?? []).map((r: { question_codigo: string }) => r.question_codigo)
  );
  const srMap = new Map<
    string,
    { consecutive_correct: number; next_review_at: string | null }
  >();
  for (const r of (srRes.data ?? []) as Array<{
    question_codigo: string;
    consecutive_correct: number;
    next_review_at: string | null;
  }>) {
    srMap.set(r.question_codigo, r);
  }
  const customTopicMap = new Map<string, string>();
  for (const t of (customTopicsRes.data ?? []) as Array<{
    question_codigo: string;
    topic_id: string;
  }>) {
    customTopicMap.set(t.question_codigo, t.topic_id);
  }

  const nowIso = new Date().toISOString();
  const questionTopicMap = new Map<string, string>();
  const topicQuestionCounts = new Map<string, number>();
  const topicErrorReviewCounts = new Map<string, number>();

  let answeredUnique = 0;
  let errorReviewCount = 0;
  let dueSpacedReviewCount = 0;
  let favoritesCount = 0;
  let firstUnanswered: (typeof sourceQuestions)[number] | null = null;

  for (const base of sourceQuestions) {
    const stat = statsMap.get(base.codigo);
    const sr = srMap.get(base.codigo);
    const attemptsCount = stat?.attemptsCount ?? 0;
    const wrongCount = stat?.wrongCount ?? 0;
    const consecutiveCorrect = sr?.consecutive_correct ?? (stat?.lastIsCorrect ? 1 : 0);
    const needsErrorReview =
      wrongCount > 0 && consecutiveCorrect < settings.errorReviewRequiredStreak;

    if (attemptsCount > 0) {
      answeredUnique += 1;
    } else if (!firstUnanswered) {
      firstUnanswered = base;
    }

    if (needsErrorReview) errorReviewCount += 1;
    if (sr?.next_review_at && sr.next_review_at <= nowIso) dueSpacedReviewCount += 1;
    if (favSet.has(base.codigo)) favoritesCount += 1;

    const topicId =
      customTopicMap.get(base.codigo) ??
      base.topicId ??
      DEFAULT_QUESTION_TOPIC_MAP[base.codigo] ??
      null;
    if (topicId) {
      questionTopicMap.set(base.codigo, topicId);
      topicQuestionCounts.set(topicId, (topicQuestionCounts.get(topicId) ?? 0) + 1);
      if (needsErrorReview) {
        topicErrorReviewCounts.set(topicId, (topicErrorReviewCounts.get(topicId) ?? 0) + 1);
      }
    }
  }

  const attemptsByTopic = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const topicId = questionTopicMap.get(a.question_codigo);
    if (!topicId) continue;
    const list = attemptsByTopic.get(topicId);
    if (list) list.push(a);
    else attemptsByTopic.set(topicId, [a]);
  }

  const topics: TopicPerformance[] = staticTopics.map((topic) => {
    const topicAttempts = attemptsByTopic.get(topic.id) ?? [];
    const totalTopicAttempts = topicAttempts.length;
    const correctAttempts = topicAttempts.filter((a) => a.is_correct).length;
    const wrongAttempts = totalTopicAttempts - correctAttempts;
    const uniqueAnsweredQuestions = new Set(topicAttempts.map((a) => a.question_codigo)).size;
    const totalQuestionsInTopic = topicQuestionCounts.get(topic.id) ?? 0;

    const accuracyPercent =
      totalTopicAttempts >= settings.minAnswersForTopicPercent
        ? Number(((correctAttempts / totalTopicAttempts) * 100).toFixed(1))
        : null;

    const recentSlice = topicAttempts.slice(-5);
    const recentAccuracyPercent =
      recentSlice.length >= settings.minAnswersForTopicPercent
        ? Number(
            (
              (recentSlice.filter((a) => a.is_correct).length / recentSlice.length) *
              100
            ).toFixed(1)
          )
        : null;

    const timed = topicAttempts.filter((a) => a.time_spent_ms > 0);
    const avgTimeMs =
      timed.length > 0
        ? Math.round(timed.reduce((acc, a) => acc + a.time_spent_ms, 0) / timed.length)
        : null;

    const mastery = computeMasteryLevel({
      totalQuestionsInTopic,
      uniqueAnsweredQuestions,
      totalAttempts: totalTopicAttempts,
      accuracyPercent,
      recentAccuracyPercent,
      recurringErrorQuestions: topicErrorReviewCounts.get(topic.id) ?? 0,
    });

    return {
      topicId: topic.id,
      topicName: topic.name,
      totalQuestionsInTopic,
      uniqueAnsweredQuestions,
      totalAttempts: totalTopicAttempts,
      correctAttempts,
      wrongAttempts,
      accuracyPercent,
      avgTimeMs,
      masteryLevel: mastery.level,
      masteryReason: mastery.reason,
      recentAccuracyPercent,
    };
  });

  const totalQuestions = sourceQuestions.length;
  const unansweredUnique = totalQuestions - answeredUnique;
  const totalAttempts = attempts.length;
  const totalCorrect = attempts.filter((a) => a.is_correct).length;
  const totalWrong = totalAttempts - totalCorrect;
  const overallAccuracy =
    totalAttempts > 0 ? Number(((totalCorrect / totalAttempts) * 100).toFixed(1)) : null;

  const completedExams = filteredExamsList.filter((e) => e.status === 'completed');
  const inProgressExam = filteredExamsList.find((e) => e.status === 'in_progress') ?? null;

  const bestExamScore =
    completedExams.length > 0
      ? Math.max(...completedExams.map((e) => e.scorePercent))
      : null;
  const latestExam = completedExams[0] ?? null;

  const attemptTimeMs = attempts.reduce((acc, a) => acc + (a.time_spent_ms || 0), 0);
  const examTimeMs = completedExams.reduce((acc, e) => acc + e.durationSeconds * 1000, 0);
  const totalStudyTimeMs = Math.max(attemptTimeMs, examTimeMs);
  const studyStreakDays = computeStudyStreak(attempts.map((a) => a.created_at));

  const rankedTopics = topics.filter((t) => t.accuracyPercent !== null);
  const bestTopics = [...rankedTopics]
    .sort((a, b) => (b.accuracyPercent ?? 0) - (a.accuracyPercent ?? 0))
    .slice(0, 3);
  const attentionTopics = [...rankedTopics]
    .filter((t) => (t.accuracyPercent ?? 100) < 75)
    .sort((a, b) => (a.accuracyPercent ?? 0) - (b.accuracyPercent ?? 0))
    .slice(0, 3);

  const lastAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const continueActivity = inProgressExam
    ? {
        type: 'exam' as const,
        title: inProgressExam.title,
        subtitle: `${inProgressExam.answeredCount} de ${inProgressExam.totalQuestions} questões respondidas`,
        href: `/simulados/${inProgressExam.id}`,
        cta: 'Retomar simulado',
      }
    : lastAttempt
      ? (() => {
          const q = sourceQuestions.find((item) => item.codigo === lastAttempt.question_codigo);
          return {
            type: 'study' as const,
            title: firstUnanswered
              ? `Continuar na questão #${firstUnanswered.numero} (${firstUnanswered.codigo})`
              : `Última questão estudada: #${q?.numero ?? ''} (${lastAttempt.question_codigo})`,
            subtitle: firstUnanswered
              ? `${unansweredUnique} questão(ões) ainda não respondida(s) no banco`
              : `Você já respondeu todas as ${totalQuestions} questões ao menos uma vez`,
            href: firstUnanswered
              ? `/estudar?codigo=${firstUnanswered.codigo}`
              : `/estudar?codigo=${lastAttempt.question_codigo}`,
            cta: 'Continuar estudando',
          };
        })()
      : null;

  const recommendations: StudyRecommendation[] = [];
  if (errorReviewCount > 0) {
    recommendations.push({
      id: 'rec-errors',
      priority: 'high',
      category: 'errors',
      title: `${errorReviewCount} questão(ões) pendente(s) na revisão de erros`,
      description: 'Refaça as questões em que houve erro recente até atingir a sequência de acertos.',
      actionLabel: 'Revisar erros agora',
      actionHref: '/revisao',
    });
  }
  if (attentionTopics.length > 0) {
    const worst = attentionTopics[0];
    recommendations.push({
      id: `rec-topic-${worst.topicId}`,
      priority: 'high',
      category: 'topic',
      title: `Reforçar: ${worst.topicName}`,
      description: `Aproveitamento atual de ${worst.accuracyPercent}% em ${worst.totalAttempts} tentativas.`,
      actionLabel: 'Estudar assunto',
      actionHref: `/estudar?topic=${worst.topicId}`,
    });
  }
  if (dueSpacedReviewCount > 0) {
    recommendations.push({
      id: 'rec-spaced',
      priority: 'medium',
      category: 'spaced_review',
      title: `${dueSpacedReviewCount} questão(ões) pronta(s) para revisão espaçada`,
      description: 'O intervalo ideal de memorização venceu para essas questões.',
      actionLabel: 'Abrir revisão espaçada',
      actionHref: '/revisao?tab=espacada',
    });
  }
  if (unansweredUnique > 0 && totalAttempts > 0) {
    recommendations.push({
      id: 'rec-unanswered',
      priority: 'medium',
      category: 'unanswered',
      title: `Explorar ${unansweredUnique} questão(ões) ainda não respondida(s)`,
      description: `Você já cobriu ${answeredUnique} de ${totalQuestions} questões do banco oficial.`,
      actionLabel: 'Estudar não respondidas',
      actionHref: '/estudar?filter=unanswered',
    });
  }

  return {
    summary: {
      totalQuestions,
      answeredUnique,
      unansweredUnique,
      totalAttempts,
      totalCorrect,
      totalWrong,
      overallAccuracy,
      completedExamsCount: completedExams.length,
      bestExamScore,
      latestExamScore: latestExam ? latestExam.scorePercent : null,
      latestExamDate: latestExam ? latestExam.finishedAt : null,
      totalStudyTimeMs,
      studyStreakDays,
      favoritesCount,
      errorReviewCount,
      dueSpacedReviewCount,
    },
    continueActivity,
    bestTopics,
    attentionTopics,
    topics,
    recommendations,
    recentExams: completedExams.slice(0, 5),
  };
}

export async function cloudGetDetailedReports(
  supabase: SupabaseClient,
  periodDays?: number | null,
  trackId?: string | null
) {
  const activeTrack = trackId && trackId !== 'all' ? trackId : undefined;
  const [questions, allExams, topics] = await Promise.all([
    cloudListQuestionsWithProgress(supabase, { trackId: activeTrack }),
    cloudListExamSessions(supabase),
    cloudGetTopicPerformances(supabase, periodDays, activeTrack),
  ]);
  const validCodes = new Set(questions.map((item) => item.codigo));
  const exams = allExams.filter(
    (e) => e.status === 'completed' && (!activeTrack || (e.config?.trackId ?? 'ireb-cpre-fl') === activeTrack)
  );

  const cutoffIso =
    periodDays && periodDays > 0
      ? new Date(Date.now() - periodDays * 86400000).toISOString()
      : null;

  let q = supabase
    .from('user_attempts')
    .select('id, question_codigo, mode, is_correct, time_spent_ms, created_at')
    .order('created_at', { ascending: true });
  if (cutoffIso) q = q.gte('created_at', cutoffIso);
  const { data: attemptsData } = await q;

  const rawAttempts = (attemptsData ?? []) as Array<{
    id: number;
    question_codigo: string;
    mode: string;
    is_correct: boolean;
    time_spent_ms: number;
    created_at: string;
  }>;
  const attempts = activeTrack
    ? rawAttempts.filter((a) => validCodes.has(a.question_codigo))
    : rawAttempts;

  const dailyMap = new Map<
    string,
    { date: string; total: number; correct: number; timeMs: number }
  >();
  for (const a of attempts) {
    const day = a.created_at.slice(0, 10);
    const cur = dailyMap.get(day) ?? { date: day, total: 0, correct: 0, timeMs: 0 };
    cur.total += 1;
    cur.correct += a.is_correct ? 1 : 0;
    cur.timeMs += a.time_spent_ms || 0;
    dailyMap.set(day, cur);
  }

  const dailyEvolution = Array.from(dailyMap.values()).map((d) => ({
    date: d.date,
    total: d.total,
    correct: d.correct,
    accuracy: d.total > 0 ? Number(((d.correct / d.total) * 100).toFixed(1)) : 0,
    studyMinutes: Number((d.timeMs / 60000).toFixed(1)),
  }));

  const attemptsByQuestion = new Map<string, typeof attempts>();
  for (const a of attempts) {
    const arr = attemptsByQuestion.get(a.question_codigo) ?? [];
    arr.push(a);
    attemptsByQuestion.set(a.question_codigo, arr);
  }

  const questionReports = questions
    .map((item) => {
      const qAttempts = attemptsByQuestion.get(item.codigo) ?? [];
      const total = qAttempts.length;
      const correct = qAttempts.filter((a) => a.is_correct).length;
      const wrong = total - correct;
      const timed = qAttempts.filter((a) => a.time_spent_ms > 0);
      const avgTimeMs =
        timed.length > 0
          ? Math.round(timed.reduce((acc, a) => acc + a.time_spent_ms, 0) / timed.length)
          : null;
      const hasImproved =
        total >= 2 && !qAttempts[0].is_correct && qAttempts[qAttempts.length - 1].is_correct;

      return {
        codigo: item.codigo,
        numero: item.numero,
        enunciado: item.enunciado,
        tipo: item.tipo,
        topicName: item.progress.topicName,
        totalAttempts: total,
        correctCount: correct,
        wrongCount: wrong,
        accuracyPercent: total > 0 ? Number(((correct / total) * 100).toFixed(1)) : null,
        avgTimeMs,
        hasImproved,
        stillStruggling: item.progress.needsErrorReview,
      };
    })
    .filter((item) => item.totalAttempts > 0);

  const filteredExams = cutoffIso
    ? exams.filter((e) => (e.finishedAt ?? e.startedAt) >= cutoffIso)
    : exams;

  const examEvolution = [...filteredExams].reverse().map((e, idx) => ({
    index: idx + 1,
    id: e.id,
    title: e.title,
    date: (e.finishedAt ?? e.startedAt).slice(0, 10),
    scorePercent: e.scorePercent,
    totalQuestions: e.totalQuestions,
    correctCount: e.correctCount,
    durationMinutes: Number((e.durationSeconds / 60).toFixed(1)),
  }));

  const totalAttempts = attempts.length;
  const totalCorrect = attempts.filter((a) => a.is_correct).length;

  return {
    general: {
      totalQuestions: questions.length,
      answeredUnique: questions.filter((item) => item.progress.attemptsCount > 0).length,
      totalAttempts,
      totalCorrect,
      totalWrong: totalAttempts - totalCorrect,
      accuracyPercent:
        totalAttempts > 0 ? Number(((totalCorrect / totalAttempts) * 100).toFixed(1)) : null,
      totalStudyTimeMs: attempts.reduce((acc, a) => acc + (a.time_spent_ms || 0), 0),
      completedExamsCount: filteredExams.length,
    },
    topics,
    dailyEvolution,
    examEvolution,
    questionReports: {
      mostWrong: [...questionReports]
        .filter((item) => item.wrongCount > 0)
        .sort((a, b) => b.wrongCount - a.wrongCount)
        .slice(0, 10),
      slowest: [...questionReports]
        .filter((item) => item.avgTimeMs !== null)
        .sort((a, b) => (b.avgTimeMs ?? 0) - (a.avgTimeMs ?? 0))
        .slice(0, 10),
      mostAttempted: [...questionReports]
        .sort((a, b) => b.totalAttempts - a.totalAttempts)
        .slice(0, 10),
      improved: questionReports.filter((item) => item.hasImproved),
      stillStruggling: questionReports.filter((item) => item.stillStruggling),
    },
    exams: filteredExams,
  };
}

export async function cloudGenerateComplementaryExplanation(
  supabase: SupabaseClient,
  userId: string,
  questionCodigo: string,
  options: { forceRegenerate?: boolean } = {}
): Promise<AIExplanationWithTrace> {
  const detail = await cloudGetQuestionDetail(supabase, questionCodigo);
  if (!detail) throw new Error(`Questão ${questionCodigo} não encontrada.`);
  if (detail.aiExplanation && !options.forceRegenerate) return detail.aiExplanation;

  const q = detail.question;
  const track = await cloudGetTrackById(supabase, q.trackId ?? 'ireb-cpre-fl');
  const graphResult = await runTutorGraph({
    question: q,
    track,
    supabase,
    userId,
  });

  const payload = {
    questionCodigo: q.codigo,
    provider: graphResult.provider,
    conceptSummary: graphResult.conceptSummary,
    distractorsAnalysis: graphResult.distractorsAnalysis,
    memoryTip: graphResult.memoryTip,
    practicalExample: graphResult.practicalExample,
  };

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('user_ai_explanations')
    .insert({
      user_id: userId,
      question_codigo: payload.questionCodigo,
      provider: payload.provider,
      concept_summary: payload.conceptSummary,
      distractors_analysis: payload.distractorsAnalysis,
      memory_tip: payload.memoryTip,
      practical_example: payload.practicalExample,
      a2ui_messages: graphResult.a2uiMessages,
      created_at: now,
    })
    .select('id')
    .single();
  if (error) throw new Error(error.message);

  return {
    id: Number(data.id),
    ...payload,
    createdAt: now,
    trace: graphResult.trace,
    sources: graphResult.sources,
    diagnosis: graphResult.diagnosis,
    a2uiMessages: graphResult.a2uiMessages,
  };
}

export async function cloudExportLearningHistory(supabase: SupabaseClient) {
  const [attempts, favorites, notes, spacedRepetition, questionTopics, examSessions, examSessionItems, settings] =
    await Promise.all([
      supabase.from('user_attempts').select('*').order('id', { ascending: true }),
      supabase.from('user_favorites').select('*').order('created_at', { ascending: true }),
      supabase.from('user_notes').select('*').order('id', { ascending: true }),
      supabase.from('user_spaced_repetition').select('*'),
      supabase.from('user_question_topics').select('*'),
      supabase.from('user_exam_sessions').select('*').order('started_at', { ascending: true }),
      supabase.from('user_exam_session_items').select('*').order('id', { ascending: true }),
      cloudGetAppSettings(supabase),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    attempts: attempts.data ?? [],
    favorites: favorites.data ?? [],
    notes: notes.data ?? [],
    spacedRepetition: spacedRepetition.data ?? [],
    questionTopics: questionTopics.data ?? [],
    examSessions: examSessions.data ?? [],
    examSessionItems: examSessionItems.data ?? [],
    settings,
  };
}
