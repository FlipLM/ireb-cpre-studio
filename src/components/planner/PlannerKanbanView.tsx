'use client';

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  GripVertical,
  Search,
  Video,
} from 'lucide-react';
import type { PlannerStatus, StudyPlanItem } from '@/lib/planner/types';
import { cn } from '@/lib/utils';
import {
  formatDateShortBR,
  getTodayIsoLocal,
  PRIORITY_META,
  STATUS_META,
} from './planner-ui';

interface PlannerKanbanViewProps {
  items: StudyPlanItem[];
  onSelectItem: (item: StudyPlanItem) => void;
  onMoveStatus: (itemId: string, newStatus: PlannerStatus) => Promise<void>;
}

const COLUMNS: PlannerStatus[] = ['todo', 'in_progress', 'review', 'done'];

export function PlannerKanbanView({
  items,
  onSelectItem,
  onMoveStatus,
}: PlannerKanbanViewProps) {
  const todayIso = useMemo(() => getTodayIsoLocal(), []);
  const [weekFilter, setWeekFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<PlannerStatus | null>(null);

  const availableWeeks = useMemo(() => {
    const set = new Set<number>();
    for (const it of items) set.add(it.weekNumber);
    return Array.from(set).sort((a, b) => a - b);
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (weekFilter !== 'all' && it.weekNumber !== Number(weekFilter)) return false;
      if (q) {
        const hay = `${it.title} ${it.unitLabel} ${it.objective}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, weekFilter, search]);

  const handleDrop = async (targetStatus: PlannerStatus) => {
    setDragOverCol(null);
    if (!draggingId) return;
    const card = items.find((x) => x.id === draggingId);
    setDraggingId(null);
    if (!card || card.status === targetStatus) return;
    await onMoveStatus(card.id, targetStatus);
  };

  return (
    <div className="space-y-4">
      {/* Kanban Filters */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWeekFilter('all')}
            className={cn(
              'px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors',
              weekFilter === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            )}
          >
            Todas ({items.length})
          </button>
          {availableWeeks.map((wk) => (
            <button
              key={wk}
              type="button"
              onClick={() => setWeekFilter(String(wk))}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors',
                weekFilter === String(wk)
                  ? 'bg-indigo-600 text-white'
                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
              )}
            >
              Semana {wk}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar assunto, EU ou card..."
            className="w-full rounded-xl border border-zinc-200 pl-9 pr-3 py-1.5 text-xs bg-zinc-50/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
          />
        </div>
      </div>

      {/* 4-column Trello-like Board */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {COLUMNS.map((colStatus) => {
          const meta = STATUS_META[colStatus];
          const colItems = filteredItems.filter((it) => it.status === colStatus);
          const isOver = dragOverCol === colStatus;

          return (
            <div
              key={colStatus}
              onDragOver={(e) => {
                e.preventDefault();
                if (dragOverCol !== colStatus) setDragOverCol(colStatus);
              }}
              onDragLeave={() => {
                if (dragOverCol === colStatus) setDragOverCol(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                void handleDrop(colStatus);
              }}
              className={cn(
                'rounded-2xl border border-t-4 bg-zinc-100/70 border-zinc-200 p-3 min-h-[260px] transition-colors',
                meta.columnAccent,
                isOver && 'bg-indigo-50/70 ring-2 ring-indigo-400'
              )}
            >
              <div className="flex items-center justify-between px-1 pb-3">
                <h3 className="text-sm font-bold text-zinc-900">{meta.label}</h3>
                <span className="px-2 py-0.5 rounded-full bg-white border border-zinc-200 text-xs font-bold text-zinc-700">
                  {colItems.length}
                </span>
              </div>

              <div className="space-y-2.5">
                {colItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-zinc-300 bg-white/50 p-4 text-center text-xs text-zinc-400">
                    Arraste um card para cá
                  </div>
                ) : (
                  colItems.map((it) => {
                    const prio = PRIORITY_META[it.priority];
                    const doneChk = it.checklist.filter((c) => c.done).length;
                    const isToday = it.scheduledDate === todayIso;
                    const nextStatus: PlannerStatus | null =
                      it.status === 'todo'
                        ? 'in_progress'
                        : it.status === 'in_progress'
                        ? 'review'
                        : it.status === 'review'
                        ? 'done'
                        : null;

                    return (
                      <div
                        key={it.id}
                        draggable
                        onDragStart={() => setDraggingId(it.id)}
                        onDragEnd={() => {
                          setDraggingId(null);
                          setDragOverCol(null);
                        }}
                        className={cn(
                          'group rounded-xl border bg-white p-3 shadow-2xs hover:shadow-md transition-all cursor-grab active:cursor-grabbing space-y-2',
                          isToday ? 'border-indigo-400 ring-1 ring-indigo-300' : 'border-zinc-200'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <GripVertical className="w-3.5 h-3.5 text-zinc-300 shrink-0 hidden sm:block" />
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-600 truncate">
                              <Calendar className="w-3 h-3 text-indigo-500" />
                              {formatDateShortBR(it.scheduledDate)} &bull; Dia {it.dayNumber}
                            </span>
                            {isToday && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold">
                                HOJE
                              </span>
                            )}
                          </div>
                          <span
                            className={cn(
                              'px-1.5 py-0.5 rounded-full border text-[10px] font-semibold shrink-0',
                              prio.badgeClass
                            )}
                          >
                            {prio.label}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectItem(it)}
                          className="w-full text-left space-y-1"
                        >
                          <div className="text-[11px] font-semibold text-indigo-700">
                            {it.unitLabel}
                          </div>
                          <div className="text-sm font-bold text-zinc-900 leading-snug group-hover:text-indigo-700">
                            {it.title}
                          </div>
                          {it.objective && (
                            <p className="text-xs text-zinc-500 line-clamp-2">{it.objective}</p>
                          )}
                        </button>

                        <div className="flex items-center justify-between pt-1.5 border-t border-zinc-100 text-[11px] text-zinc-500">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {it.estimatedMinutes}m
                            </span>
                            <span>
                              {doneChk}/{it.checklist.length}
                            </span>
                            {it.pdfUrl && <FileText className="w-3 h-3 text-indigo-600" />}
                            {it.videos.length > 0 && <Video className="w-3 h-3 text-rose-600" />}
                          </div>

                          <div className="flex items-center gap-1">
                            {nextStatus ? (
                              <button
                                type="button"
                                onClick={() => void onMoveStatus(it.id, nextStatus)}
                                title={`Avançar para ${STATUS_META[nextStatus].label}`}
                                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-zinc-100 hover:bg-indigo-600 hover:text-white text-zinc-700 font-semibold transition-colors"
                              >
                                Avançar
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Feito
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
