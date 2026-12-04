'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileText,
  Flame,
  Gauge,
  Kanban,
  ListChecks,
  Plus,
  RefreshCw,
  Sparkles,
  Target,
  Video,
} from 'lucide-react';
import { useTrack } from '@/components/TrackContext';
import { CreateCardModal, GeneratePlanModal } from '@/components/planner/GeneratePlanModal';
import { PlannerCalendarView } from '@/components/planner/PlannerCalendarView';
import { PlannerKanbanView } from '@/components/planner/PlannerKanbanView';
import { StudyDayModal } from '@/components/planner/StudyDayModal';
import {
  formatDateShortBR,
  getTodayIsoLocal,
  PRIORITY_META,
  STATUS_META,
} from '@/components/planner/planner-ui';
import type { PlannerPayload, PlannerStatus, StudyPlanItem } from '@/lib/planner/types';
import { cn } from '@/lib/utils';

type ViewMode = 'calendar' | 'kanban' | 'weeks';

export default function CronogramaPage() {
  const { activeTrackId, activeTrack, tracks, setActiveTrackId } = useTrack();
  const effectiveTrackId =
    activeTrackId && activeTrackId !== 'all'
      ? activeTrackId
      : tracks[0]?.id ?? 'ireb-cpre-fl';
  const effectiveTrack =
    activeTrack ?? tracks.find((t) => t.id === effectiveTrackId) ?? tracks[0];

  const [viewMode, setViewMode] = useState<ViewMode>('calendar');
  const [payload, setPayload] = useState<PlannerPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const fetchPlanner = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/planner?trackId=${encodeURIComponent(effectiveTrackId)}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Erro ao carregar cronograma.');
      }
      setPayload(data as PlannerPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao carregar dados.');
    } finally {
      setLoading(false);
    }
  }, [effectiveTrackId]);

  useEffect(() => {
    void fetchPlanner();
  }, [fetchPlanner]);

  const items = payload?.items ?? [];
  const plan = payload?.plan ?? null;
  const liveMetrics = payload?.liveMetrics;

  const selectedItem = useMemo(
    () => items.find((it) => it.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const todayIso = useMemo(() => getTodayIsoLocal(), []);

  const todayOrNextItem = useMemo(() => {
    if (items.length === 0) return null;
    const exactToday = items.find((it) => it.scheduledDate === todayIso && it.status !== 'done');
    if (exactToday) return exactToday;
    const firstPending = items.find((it) => it.status !== 'done');
    return firstPending ?? items[0];
  }, [items, todayIso]);

  const doneCount = useMemo(() => items.filter((it) => it.status === 'done').length, [items]);
  const progressPct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;

  const groupedByWeek = useMemo(() => {
    const map = new Map<number, StudyPlanItem[]>();
    for (const it of items) {
      const arr = map.get(it.weekNumber) ?? [];
      arr.push(it);
      map.set(it.weekNumber, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [items]);

  const handleUpdateItem = useCallback(
    async (itemId: string, patch: Record<string, unknown>) => {
      // Atualização otimista
      setPayload((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((it) => {
            if (it.id !== itemId) return it;
            return {
              ...it,
              ...(patch.status ? { status: patch.status as PlannerStatus } : {}),
              ...(patch.scheduledDate ? { scheduledDate: String(patch.scheduledDate) } : {}),
              ...(patch.title ? { title: String(patch.title) } : {}),
              ...(patch.unitLabel !== undefined ? { unitLabel: String(patch.unitLabel) } : {}),
              ...(patch.objective !== undefined ? { objective: String(patch.objective) } : {}),
              ...(patch.priority ? { priority: patch.priority as StudyPlanItem['priority'] } : {}),
              ...(patch.targetQuestions !== undefined
                ? { targetQuestions: Number(patch.targetQuestions) }
                : {}),
              ...(patch.estimatedMinutes !== undefined
                ? { estimatedMinutes: Number(patch.estimatedMinutes) }
                : {}),
              ...(patch.explanationMd !== undefined
                ? { explanationMd: String(patch.explanationMd) }
                : {}),
              ...(patch.checklist ? { checklist: patch.checklist as StudyPlanItem['checklist'] } : {}),
              ...(patch.videos ? { videos: patch.videos as StudyPlanItem['videos'] } : {}),
              ...(patch.references
                ? { references: patch.references as StudyPlanItem['references'] }
                : {}),
              ...(patch.notes !== undefined ? { notes: String(patch.notes) } : {}),
            };
          }),
        };
      });

      const res = await fetch(`/api/planner/items/${encodeURIComponent(itemId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        await fetchPlanner();
        return;
      }
      const data = (await res.json()) as { item?: StudyPlanItem };
      if (data.item) {
        setPayload((prev) =>
          prev
            ? { ...prev, items: prev.items.map((it) => (it.id === itemId ? data.item! : it)) }
            : prev
        );
      }
    },
    [fetchPlanner]
  );

  const handleMoveStatus = useCallback(
    async (itemId: string, newStatus: PlannerStatus) => {
      await handleUpdateItem(itemId, { status: newStatus });
    },
    [handleUpdateItem]
  );

  const handleDeleteItem = useCallback(async (itemId: string) => {
    const res = await fetch(`/api/planner/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setSelectedItemId(null);
      setPayload((prev) =>
        prev ? { ...prev, items: prev.items.filter((it) => it.id !== itemId) } : prev
      );
    }
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 text-xs font-semibold">
              <Target className="w-3.5 h-3.5" />
              Cronograma &amp; Planejamento META
            </span>
            {activeTrackId === 'all' && tracks.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTrackId(effectiveTrackId)}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                Exibindo trilha: {effectiveTrack?.title ?? effectiveTrackId}
              </button>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
            {plan ? plan.title : `Cronograma — ${effectiveTrack?.title ?? effectiveTrackId}`}
          </h1>
          <p className="text-sm text-zinc-600 max-w-3xl">
            {plan?.goalSummary ||
              'Organize seus dias de estudo em Calendário ou quadro Kanban (estilo Trello) com explicações completas, PDFs, videoaulas e prática direta.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
          >
            <Plus className="w-4 h-4" />
            Novo Card
          </button>
          <button
            type="button"
            onClick={() => setGenerateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 shadow-2xs"
          >
            <Sparkles className="w-4 h-4" />
            Gerar / Replanejar
          </button>
          <button
            type="button"
            onClick={() => void fetchPlanner()}
            className="p-2 rounded-xl border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
            title="Atualizar dados"
          >
            <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Strip + Today's Mission */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>Progresso do Cronograma</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-zinc-900">
              {doneCount}/{items.length}
            </span>
            <span className="text-xs font-semibold text-emerald-700">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-zinc-100 overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>Questões Hoje (App)</span>
            <Flame className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-zinc-900">
              {liveMetrics?.todayAttempts ?? 0}
            </span>
            {liveMetrics?.todayAccuracy !== null && liveMetrics?.todayAccuracy !== undefined && (
              <span className="text-xs font-semibold text-indigo-700">
                {liveMetrics.todayAccuracy}% acerto
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500">
            Total acumulado: {liveMetrics?.overallAttempts ?? 0} tentativas (
            {liveMetrics?.completedExamsCount ?? 0} simulados)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-zinc-500">
            <span>Ritmo Médio / Questão</span>
            <Gauge className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-zinc-900">
              {liveMetrics?.overallAvgSec !== null && liveMetrics?.overallAvgSec !== undefined
                ? `${liveMetrics.overallAvgSec}s`
                : '--'}
            </span>
            <span className="text-xs font-semibold text-zinc-500">meta ≤ 100s/q</span>
          </div>
          <p className="text-xs text-zinc-500">
            {liveMetrics?.overallAccuracy !== null && liveMetrics?.overallAccuracy !== undefined
              ? `Acurácia geral: ${liveMetrics.overallAccuracy}% (corte 70%)`
              : 'Responda sem IA para medir ritmo real'}
          </p>
        </div>

        <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-2xl p-4 text-white flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-100">
            <span>Missão Atual</span>
            <BookOpen className="w-4 h-4" />
          </div>
          {todayOrNextItem ? (
            <>
              <div className="space-y-0.5">
                <div className="text-[11px] text-indigo-100 font-medium">
                  Dia {todayOrNextItem.dayNumber} ({formatDateShortBR(todayOrNextItem.scheduledDate)}) &bull;{' '}
                  {todayOrNextItem.unitLabel}
                </div>
                <div className="text-sm font-bold leading-snug line-clamp-2">
                  {todayOrNextItem.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItemId(todayOrNextItem.id)}
                className="w-full rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-semibold text-white text-center transition-colors"
              >
                Abrir Estúdio do Dia
              </button>
            </>
          ) : (
            <div className="text-xs text-indigo-100">
              Nenhum card criado nesta trilha ainda.
            </div>
          )}
        </div>
      </div>

      {/* View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-zinc-200/70 p-1">
          {[
            { id: 'calendar' as const, label: 'Calendário', icon: CalendarDays },
            { id: 'kanban' as const, label: 'Kanban (Trello)', icon: Kanban },
            { id: 'weeks' as const, label: 'Por Semanas', icon: ListChecks },
          ].map((v) => {
            const Icon = v.icon;
            const active = viewMode === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setViewMode(v.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all',
                  active
                    ? 'bg-white text-zinc-900 shadow-2xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                )}
              >
                <Icon className="w-4 h-4" />
                {v.label}
              </button>
            );
          })}
        </div>

        <div className="text-xs text-zinc-500">
          Clique em qualquer dia/card para abrir <strong>Explicação</strong>, <strong>PDF</strong>,{' '}
          <strong>Videoaulas</strong> e <strong>Questões</strong>.
        </div>
      </div>

      {/* Main Content */}
      {loading && !payload ? (
        <div className="bg-white rounded-2xl border border-zinc-200 p-10 text-center text-sm text-zinc-500">
          Carregando seu cronograma inteligente...
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-zinc-300 p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
            <CalendarDays className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-lg font-bold text-zinc-900">
              Nenhum cronograma ativo para {effectiveTrack?.title ?? effectiveTrackId}
            </h2>
            <p className="text-sm text-zinc-600">
              Você pode gerar um plano completo automático (com explicações, videoaulas e revisões)
              ou adicionar seus cards manualmente para esta certificação/concurso.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setGenerateOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <Sparkles className="w-4 h-4" />
              Gerar Cronograma com IA
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 hover:bg-zinc-50"
            >
              <Plus className="w-4 h-4" />
              Criar Primeiro Card
            </button>
          </div>
        </div>
      ) : viewMode === 'calendar' ? (
        <PlannerCalendarView
          items={items}
          attemptsByDate={liveMetrics?.attemptsByDate ?? {}}
          onSelectItem={(it) => setSelectedItemId(it.id)}
        />
      ) : viewMode === 'kanban' ? (
        <PlannerKanbanView
          items={items}
          onSelectItem={(it) => setSelectedItemId(it.id)}
          onMoveStatus={handleMoveStatus}
        />
      ) : (
        <div className="space-y-5">
          {groupedByWeek.map(([wk, wkItems]) => {
            const wkDone = wkItems.filter((x) => x.status === 'done').length;
            return (
              <div
                key={wk}
                className="bg-white rounded-2xl border border-zinc-200 overflow-hidden"
              >
                <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/80 flex items-center justify-between">
                  <div className="font-bold text-sm sm:text-base text-zinc-900">
                    Semana {wk}
                  </div>
                  <span className="text-xs font-semibold text-zinc-600">
                    {wkDone}/{wkItems.length} concluídos
                  </span>
                </div>
                <div className="divide-y divide-zinc-100">
                  {wkItems.map((it) => {
                    const st = STATUS_META[it.status];
                    const prio = PRIORITY_META[it.priority];
                    const chkDone = it.checklist.filter((c) => c.done).length;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setSelectedItemId(it.id)}
                        className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-indigo-50/35 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-indigo-700">
                              Dia {String(it.dayNumber).padStart(2, '0')} &bull;{' '}
                              {formatDateShortBR(it.scheduledDate)}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-medium">
                              {it.unitLabel}
                            </span>
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full border font-medium',
                                prio.badgeClass
                              )}
                            >
                              {prio.label}
                            </span>
                          </div>
                          <div className="text-sm font-bold text-zinc-900">{it.title}</div>
                          <div className="text-xs text-zinc-500 line-clamp-1">{it.objective}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                          {it.pdfUrl && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-medium">
                              <FileText className="w-3.5 h-3.5" />
                              PDF
                            </span>
                          )}
                          {it.videos.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 text-rose-700 font-medium">
                              <Video className="w-3.5 h-3.5" />
                              {it.videos.length}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-zinc-500">
                            <Clock className="w-3.5 h-3.5" />
                            {it.estimatedMinutes}m
                          </span>
                          <span className="text-zinc-500">
                            {chkDone}/{it.checklist.length}
                          </span>
                          <span
                            className={cn(
                              'px-2.5 py-1 rounded-full border font-semibold',
                              st.badgeClass
                            )}
                          >
                            {st.shortLabel}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <StudyDayModal
        item={selectedItem}
        onClose={() => setSelectedItemId(null)}
        onUpdateItem={handleUpdateItem}
        onDeleteItem={handleDeleteItem}
      />

      <GeneratePlanModal
        open={generateOpen}
        trackId={effectiveTrackId}
        trackTitle={effectiveTrack?.title ?? effectiveTrackId}
        onClose={() => setGenerateOpen(false)}
        onGenerated={fetchPlanner}
      />

      <CreateCardModal
        open={createOpen}
        trackId={effectiveTrackId}
        planId={plan?.id}
        onClose={() => setCreateOpen(false)}
        onCreated={fetchPlanner}
      />
    </div>
  );
}
