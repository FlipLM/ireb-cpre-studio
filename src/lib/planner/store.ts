import type { SupabaseClient } from '@supabase/supabase-js';
import {
  addDaysIso,
  buildIreb30DayBlueprint,
  type BlueprintItemSeed,
  type BlueprintPlanMeta,
} from './ireb-cpre-blueprint';
import type {
  PlannerChecklistItem,
  PlannerLiveMetrics,
  PlannerPayload,
  PlannerPracticeMode,
  PlannerPriority,
  PlannerReference,
  PlannerStatus,
  PlannerVideo,
  StudyPlan,
  StudyPlanItem,
} from './types';

function mapPlanRow(row: Record<string, unknown>): StudyPlan {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    trackId: String(row.track_id),
    title: String(row.title),
    goalSummary: String(row.goal_summary ?? ''),
    startDate: String(row.start_date),
    targetDate: String(row.target_date),
    dailyMinutes: Number(row.daily_minutes ?? 90),
    status: (row.status as StudyPlan['status']) ?? 'active',
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapItemRow(row: Record<string, unknown>): StudyPlanItem {
  return {
    id: String(row.id),
    planId: String(row.plan_id),
    userId: String(row.user_id),
    trackId: String(row.track_id),
    dayNumber: Number(row.day_number ?? 1),
    weekNumber: Number(row.week_number ?? 1),
    scheduledDate: String(row.scheduled_date),
    unitLabel: String(row.unit_label ?? ''),
    title: String(row.title),
    objective: String(row.objective ?? ''),
    status: (row.status as PlannerStatus) ?? 'todo',
    priority: (row.priority as PlannerPriority) ?? 'normal',
    estimatedMinutes: Number(row.estimated_minutes ?? 90),
    topicId: row.topic_id ? String(row.topic_id) : null,
    practiceMode: (row.practice_mode as PlannerPracticeMode) ?? 'topic',
    targetQuestions: Number(row.target_questions ?? 0),
    targetSecondsPerQ: Number(row.target_seconds_per_q ?? 100),
    explanationMd: String(row.explanation_md ?? ''),
    pdfUrl: row.pdf_url ? String(row.pdf_url) : null,
    videos: Array.isArray(row.videos_json) ? (row.videos_json as PlannerVideo[]) : [],
    references: Array.isArray(row.references_json)
      ? (row.references_json as PlannerReference[])
      : [],
    checklist: Array.isArray(row.checklist_json)
      ? (row.checklist_json as PlannerChecklistItem[])
      : [],
    notes: String(row.notes ?? ''),
    sortOrder: Number(row.sort_order ?? 0),
    completedAt: row.completed_at ? String(row.completed_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function getTodayIsoBr(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback UTC
  }
  return new Date().toISOString().slice(0, 10);
}

function toDateIsoBr(isoTimestamp: string): string {
  try {
    const dt = new Date(isoTimestamp);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(dt);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return isoTimestamp.slice(0, 10);
}

export async function computePlannerLiveMetrics(
  supabase: SupabaseClient,
  userId: string
): Promise<PlannerLiveMetrics> {
  const todayIso = getTodayIsoBr();
  const cutoffIso = addDaysIso(todayIso, -60);

  const [attemptsRes, examsRes] = await Promise.all([
    supabase
      .from('user_attempts')
      .select('is_correct, time_spent_ms, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('user_exam_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'completed'),
  ]);

  const attempts = attemptsRes.data ?? [];
  const attemptsByDate: Record<string, { attempts: number; correct: number }> = {};

  let todayAttempts = 0;
  let todayCorrect = 0;
  let todayTimeMs = 0;
  let overallAttempts = 0;
  let overallCorrect = 0;
  let overallTimeMs = 0;

  for (const row of attempts) {
    const ok = Boolean(row.is_correct);
    const ms = Number(row.time_spent_ms ?? 0);
    overallAttempts += 1;
    if (ok) overallCorrect += 1;
    if (ms > 0 && ms < 1800000) overallTimeMs += ms;

    const dateKey = row.created_at ? toDateIsoBr(String(row.created_at)) : '';
    if (dateKey && dateKey >= cutoffIso) {
      if (!attemptsByDate[dateKey]) {
        attemptsByDate[dateKey] = { attempts: 0, correct: 0 };
      }
      attemptsByDate[dateKey].attempts += 1;
      if (ok) attemptsByDate[dateKey].correct += 1;
    }

    if (dateKey === todayIso) {
      todayAttempts += 1;
      if (ok) todayCorrect += 1;
      if (ms > 0 && ms < 1800000) todayTimeMs += ms;
    }
  }

  return {
    todayAttempts,
    todayCorrect,
    todayAccuracy: todayAttempts > 0 ? Math.round((todayCorrect / todayAttempts) * 1000) / 10 : null,
    todayAvgSec: todayAttempts > 0 && todayTimeMs > 0 ? Math.round((todayTimeMs / todayAttempts / 1000) * 10) / 10 : null,
    overallAttempts,
    overallAccuracy: overallAttempts > 0 ? Math.round((overallCorrect / overallAttempts) * 1000) / 10 : null,
    overallAvgSec: overallAttempts > 0 && overallTimeMs > 0 ? Math.round((overallTimeMs / overallAttempts / 1000) * 10) / 10 : null,
    completedExamsCount: examsRes.count ?? 0,
    attemptsByDate,
  };
}

export async function saveGeneratedPlan(
  supabase: SupabaseClient,
  userId: string,
  trackId: string,
  planMeta: BlueprintPlanMeta,
  items: BlueprintItemSeed[]
): Promise<{ plan: StudyPlan; items: StudyPlanItem[] }> {
  await supabase
    .from('study_plans')
    .update({ status: 'archived', updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('track_id', trackId)
    .eq('status', 'active');

  const { data: planData, error: planErr } = await supabase
    .from('study_plans')
    .insert({
      user_id: userId,
      track_id: trackId,
      title: planMeta.title,
      goal_summary: planMeta.goalSummary,
      start_date: planMeta.startDate,
      target_date: planMeta.targetDate,
      daily_minutes: planMeta.dailyMinutes,
      status: 'active',
    })
    .select('*')
    .single();

  if (planErr || !planData) {
    throw new Error(planErr?.message ?? 'Erro ao salvar plano de estudos.');
  }

  const plan = mapPlanRow(planData as Record<string, unknown>);
  if (items.length === 0) {
    return { plan, items: [] };
  }

  const rows = items.map((item, idx) => ({
    plan_id: plan.id,
    user_id: userId,
    track_id: trackId,
    day_number: item.dayNumber,
    week_number: item.weekNumber,
    scheduled_date: item.scheduledDate,
    unit_label: item.unitLabel,
    title: item.title,
    objective: item.objective,
    status: 'todo',
    priority: item.priority,
    estimated_minutes: item.estimatedMinutes,
    topic_id: item.topicId,
    practice_mode: item.practiceMode,
    target_questions: item.targetQuestions,
    target_seconds_per_q: item.targetSecondsPerQ,
    explanation_md: item.explanationMd,
    pdf_url: item.pdfUrl,
    videos_json: item.videos,
    references_json: item.references,
    checklist_json: item.checklist,
    notes: '',
    sort_order: idx,
  }));

  const { data: insertedItems, error: itemsErr } = await supabase
    .from('study_plan_items')
    .insert(rows)
    .select('*')
    .order('scheduled_date', { ascending: true })
    .order('sort_order', { ascending: true });

  if (itemsErr) {
    throw new Error(itemsErr.message);
  }

  return {
    plan,
    items: (insertedItems ?? []).map((r) => mapItemRow(r as Record<string, unknown>)),
  };
}

export async function getPlannerData(
  supabase: SupabaseClient,
  userId: string,
  trackId: string
): Promise<PlannerPayload> {
  const [{ data: existingPlans, error: planErr }, liveMetrics] = await Promise.all([
    supabase
      .from('study_plans')
      .select('*')
      .eq('user_id', userId)
      .eq('track_id', trackId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(1),
    computePlannerLiveMetrics(supabase, userId),
  ]);

  if (planErr) {
    throw new Error(planErr.message);
  }

  if (!existingPlans || existingPlans.length === 0) {
    if (trackId === 'ireb-cpre-fl') {
      // Verifica se já existe algum plano arquivado para evitar reseed involuntário após arquivamento manual
      const { count } = await supabase
        .from('study_plans')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('track_id', 'ireb-cpre-fl');

      if ((count ?? 0) === 0) {
        const bp = buildIreb30DayBlueprint('2026-12-04');
        const created = await saveGeneratedPlan(supabase, userId, 'ireb-cpre-fl', bp.plan, bp.items);
        return { plan: created.plan, items: created.items, liveMetrics };
      }
    }
    return { plan: null, items: [], liveMetrics };
  }

  const plan = mapPlanRow(existingPlans[0] as Record<string, unknown>);
  const { data: itemsData, error: itemsErr } = await supabase
    .from('study_plan_items')
    .select('*')
    .eq('plan_id', plan.id)
    .eq('user_id', userId)
    .order('scheduled_date', { ascending: true })
    .order('sort_order', { ascending: true });

  if (itemsErr) {
    throw new Error(itemsErr.message);
  }

  return {
    plan,
    items: (itemsData ?? []).map((r) => mapItemRow(r as Record<string, unknown>)),
    liveMetrics,
  };
}

export async function reseedIrebPlan(
  supabase: SupabaseClient,
  userId: string,
  startDateIso: string
): Promise<{ plan: StudyPlan; items: StudyPlanItem[] }> {
  const bp = buildIreb30DayBlueprint(startDateIso);
  return saveGeneratedPlan(supabase, userId, 'ireb-cpre-fl', bp.plan, bp.items);
}

export async function createEmptyPlanForTrack(
  supabase: SupabaseClient,
  userId: string,
  trackId: string,
  trackTitle: string,
  startDateIso: string,
  dailyMinutes = 90
): Promise<StudyPlan> {
  const created = await saveGeneratedPlan(
    supabase,
    userId,
    trackId,
    {
      title: `Cronograma META — ${trackTitle}`,
      goalSummary: `Planejamento modular de estudos para ${trackTitle}.`,
      startDate: startDateIso,
      targetDate: addDaysIso(startDateIso, 29),
      dailyMinutes,
    },
    []
  );
  return created.plan;
}

export async function createPlanItem(
  supabase: SupabaseClient,
  userId: string,
  input: {
    trackId: string;
    planId?: string;
    dayNumber?: number;
    weekNumber?: number;
    scheduledDate: string;
    unitLabel: string;
    title: string;
    objective: string;
    status: PlannerStatus;
    priority: PlannerPriority;
    estimatedMinutes: number;
    topicId?: string | null;
    practiceMode: PlannerPracticeMode;
    targetQuestions: number;
    targetSecondsPerQ: number;
    explanationMd: string;
    pdfUrl?: string | null;
    videos: PlannerVideo[];
    references: PlannerReference[];
    checklist: PlannerChecklistItem[];
    notes: string;
  }
): Promise<StudyPlanItem> {
  let planId = input.planId;
  if (!planId) {
    const { data: activePlan } = await supabase
      .from('study_plans')
      .select('id')
      .eq('user_id', userId)
      .eq('track_id', input.trackId)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();

    if (activePlan?.id) {
      planId = String(activePlan.id);
    } else {
      const { data: trackRow } = await supabase
        .from('study_tracks')
        .select('title')
        .eq('id', input.trackId)
        .maybeSingle();
      const createdPlan = await createEmptyPlanForTrack(
        supabase,
        userId,
        input.trackId,
        String(trackRow?.title ?? input.trackId),
        input.scheduledDate
      );
      planId = createdPlan.id;
    }
  }

  const { count } = await supabase
    .from('study_plan_items')
    .select('id', { count: 'exact', head: true })
    .eq('plan_id', planId)
    .eq('user_id', userId);

  const nextNum = (count ?? 0) + 1;
  const dayNumber = input.dayNumber ?? nextNum;
  const weekNumber = input.weekNumber ?? Math.max(1, Math.ceil(dayNumber / 7));

  const { data, error } = await supabase
    .from('study_plan_items')
    .insert({
      plan_id: planId,
      user_id: userId,
      track_id: input.trackId,
      day_number: dayNumber,
      week_number: weekNumber,
      scheduled_date: input.scheduledDate,
      unit_label: input.unitLabel,
      title: input.title,
      objective: input.objective,
      status: input.status,
      priority: input.priority,
      estimated_minutes: input.estimatedMinutes,
      topic_id: input.topicId ?? null,
      practice_mode: input.practiceMode,
      target_questions: input.targetQuestions,
      target_seconds_per_q: input.targetSecondsPerQ,
      explanation_md: input.explanationMd,
      pdf_url: input.pdfUrl ?? null,
      videos_json: input.videos,
      references_json: input.references,
      checklist_json: input.checklist,
      notes: input.notes,
      sort_order: nextNum,
      completed_at: input.status === 'done' ? new Date().toISOString() : null,
    })
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Erro ao criar card no cronograma.');
  }

  return mapItemRow(data as Record<string, unknown>);
}

export async function updatePlanItem(
  supabase: SupabaseClient,
  userId: string,
  itemId: string,
  patch: Record<string, unknown>
): Promise<StudyPlanItem> {
  const dbPatch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (patch.scheduledDate !== undefined) dbPatch.scheduled_date = patch.scheduledDate;
  if (patch.dayNumber !== undefined) dbPatch.day_number = patch.dayNumber;
  if (patch.weekNumber !== undefined) dbPatch.week_number = patch.weekNumber;
  if (patch.unitLabel !== undefined) dbPatch.unit_label = patch.unitLabel;
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.objective !== undefined) dbPatch.objective = patch.objective;
  if (patch.status !== undefined) {
    dbPatch.status = patch.status;
    dbPatch.completed_at = patch.status === 'done' ? new Date().toISOString() : null;
  }
  if (patch.priority !== undefined) dbPatch.priority = patch.priority;
  if (patch.estimatedMinutes !== undefined) dbPatch.estimated_minutes = patch.estimatedMinutes;
  if (patch.topicId !== undefined) dbPatch.topic_id = patch.topicId;
  if (patch.practiceMode !== undefined) dbPatch.practice_mode = patch.practiceMode;
  if (patch.targetQuestions !== undefined) dbPatch.target_questions = patch.targetQuestions;
  if (patch.targetSecondsPerQ !== undefined) dbPatch.target_seconds_per_q = patch.targetSecondsPerQ;
  if (patch.explanationMd !== undefined) dbPatch.explanation_md = patch.explanationMd;
  if (patch.pdfUrl !== undefined) dbPatch.pdf_url = patch.pdfUrl;
  if (patch.videos !== undefined) dbPatch.videos_json = patch.videos;
  if (patch.references !== undefined) dbPatch.references_json = patch.references;
  if (patch.checklist !== undefined) dbPatch.checklist_json = patch.checklist;
  if (patch.notes !== undefined) dbPatch.notes = patch.notes;
  if (patch.sortOrder !== undefined) dbPatch.sort_order = patch.sortOrder;

  const { data, error } = await supabase
    .from('study_plan_items')
    .update(dbPatch)
    .eq('id', itemId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Erro ao atualizar item do cronograma.');
  }

  return mapItemRow(data as Record<string, unknown>);
}

export async function deletePlanItem(
  supabase: SupabaseClient,
  userId: string,
  itemId: string
): Promise<void> {
  const { error } = await supabase
    .from('study_plan_items')
    .delete()
    .eq('id', itemId)
    .eq('user_id', userId);

  if (error) {
    throw new Error(error.message);
  }
}
