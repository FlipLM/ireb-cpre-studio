'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Flame,
  Video,
} from 'lucide-react';
import type { StudyPlanItem } from '@/lib/planner/types';
import { cn } from '@/lib/utils';
import {
  formatDateShortBR,
  getTodayIsoLocal,
  PRIORITY_META,
  STATUS_META,
} from './planner-ui';

interface PlannerCalendarViewProps {
  items: StudyPlanItem[];
  attemptsByDate: Record<string, { attempts: number; correct: number }>;
  onSelectItem: (item: StudyPlanItem) => void;
}

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function getInitialMonth(items: StudyPlanItem[], todayIso: string): { year: number; month: number } {
  const firstScheduled = items[0]?.scheduledDate;
  const ref = firstScheduled && todayIso < firstScheduled ? firstScheduled : todayIso;
  const [y, m] = ref.split('-').map(Number);
  return { year: y || 2026, month: (m || 12) - 1 };
}

export function PlannerCalendarView({
  items,
  attemptsByDate,
  onSelectItem,
}: PlannerCalendarViewProps) {
  const todayIso = useMemo(() => getTodayIsoLocal(), []);
  const initial = useMemo(() => getInitialMonth(items, todayIso), [items, todayIso]);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);

  const itemsByDate = useMemo(() => {
    const map: Record<string, StudyPlanItem[]> = {};
    for (const it of items) {
      if (!map[it.scheduledDate]) map[it.scheduledDate] = [];
      map[it.scheduledDate].push(it);
    }
    return map;
  }, [items]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1));
    const startWeekday = firstDay.getUTCDay(); // 0 = Dom
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    const cells: Array<{ iso: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const mm = String(viewMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      cells.push({ iso: `${viewYear}-${mm}-${dd}`, day: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, day: null });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthItems = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    return items.filter((it) => it.scheduledDate.startsWith(prefix));
  }, [items, viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const [y, m] = todayIso.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  return (
    <div className="space-y-4">
      {/* Calendar Header Controls */}
      <div className="bg-white rounded-2xl border border-zinc-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={goPrevMonth}
            className="p-2 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-zinc-700"
            aria-label="Mês anterior"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h3 className="text-base sm:text-lg font-bold text-zinc-900 min-w-[175px] text-center">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </h3>
          <button
            type="button"
            onClick={goNextMonth}
            className="p-2 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-zinc-700"
            aria-label="Próximo mês"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={goToday}
            className="px-3 py-1.5 rounded-xl border border-zinc-200 font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            Ir para Hoje ({formatDateShortBR(todayIso)})
          </button>
          <span className="hidden sm:inline-flex items-center gap-1 text-zinc-500">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Crítico
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-zinc-500">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Alta
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 text-zinc-500">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Concluído
          </span>
        </div>
      </div>

      {/* Desktop Monthly Grid */}
      <div className="hidden md:block bg-white rounded-2xl border border-zinc-200 overflow-hidden">
        <div className="grid grid-cols-7 border-b border-zinc-200 bg-zinc-50/80">
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              className="py-2.5 px-3 text-center text-xs font-semibold uppercase tracking-wider text-zinc-500"
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {calendarCells.map((cell, idx) => {
            if (!cell.iso || cell.day === null) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[126px] border-b border-r border-zinc-100 bg-zinc-50/40"
                />
              );
            }
            const dayItems = itemsByDate[cell.iso] ?? [];
            const dayStats = attemptsByDate[cell.iso];
            const isToday = cell.iso === todayIso;

            return (
              <div
                key={cell.iso}
                className={cn(
                  'min-h-[126px] p-2 border-b border-r border-zinc-100 flex flex-col gap-1.5 transition-colors',
                  isToday ? 'bg-indigo-50/40 ring-1 ring-inset ring-indigo-300' : 'bg-white'
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      'inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold',
                      isToday ? 'bg-indigo-600 text-white' : 'text-zinc-700'
                    )}
                  >
                    {cell.day}
                  </span>
                  {dayStats && (
                    <span
                      title={`${dayStats.attempts} questões respondidas neste dia (${dayStats.correct} acertos)`}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-semibold text-emerald-700"
                    >
                      <Flame className="w-2.5 h-2.5" />
                      {dayStats.attempts}q
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 flex-1">
                  {dayItems.map((it) => {
                    const doneChk = it.checklist.filter((c) => c.done).length;
                    const prio = PRIORITY_META[it.priority];
                    const isDone = it.status === 'done';

                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => onSelectItem(it)}
                        className={cn(
                          'w-full text-left rounded-xl border p-2 transition-all hover:shadow-sm',
                          isDone
                            ? 'border-emerald-200 bg-emerald-50/70'
                            : it.priority === 'critical'
                            ? 'border-rose-200 bg-rose-50/50 hover:border-rose-300'
                            : 'border-zinc-200 bg-zinc-50/70 hover:border-indigo-300'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-zinc-600 truncate">
                            <span
                              className={cn(
                                'w-2 h-2 rounded-full shrink-0',
                                isDone ? 'bg-emerald-500' : prio.dotClass
                              )}
                            />
                            Dia {it.dayNumber} &bull; {it.unitLabel}
                          </span>
                          {isDone && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                        </div>
                        <div
                          className={cn(
                            'text-xs font-semibold leading-snug line-clamp-2',
                            isDone ? 'text-emerald-950 line-through decoration-emerald-400/70' : 'text-zinc-900'
                          )}
                        >
                          {it.title}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-500">
                          <span>
                            {it.targetQuestions > 0 ? `${it.targetQuestions}q` : 'Leve'} &bull;{' '}
                            {doneChk}/{it.checklist.length}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {it.pdfUrl && <FileText className="w-2.5 h-2.5 text-indigo-600" />}
                            {it.videos.length > 0 && <Video className="w-2.5 h-2.5 text-rose-600" />}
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
      </div>

      {/* Mobile Agenda View (friendly on phones) */}
      <div className="md:hidden space-y-2.5">
        {monthItems.length === 0 ? (
          <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-center text-sm text-zinc-500">
            Nenhuma sessão agendada neste mês. Use as setas acima para navegar.
          </div>
        ) : (
          monthItems.map((it) => {
            const st = STATUS_META[it.status];
            const prio = PRIORITY_META[it.priority];
            const isToday = it.scheduledDate === todayIso;
            const doneChk = it.checklist.filter((c) => c.done).length;

            return (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelectItem(it)}
                className={cn(
                  'w-full text-left bg-white rounded-2xl border p-3.5 space-y-2 transition-colors',
                  isToday ? 'border-indigo-400 ring-2 ring-indigo-500/15' : 'border-zinc-200'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700">
                    <span className={cn('w-2 h-2 rounded-full', prio.dotClass)} />
                    <span>
                      {formatDateShortBR(it.scheduledDate)} &bull; Dia {it.dayNumber}
                    </span>
                    {isToday && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px]">
                        HOJE
                      </span>
                    )}
                  </div>
                  <span className={cn('px-2 py-0.5 rounded-full border text-[10px] font-semibold', st.badgeClass)}>
                    {st.shortLabel}
                  </span>
                </div>
                <div className="text-sm font-bold text-zinc-900">{it.title}</div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500">
                  <span>{it.unitLabel}</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    {it.estimatedMinutes} min
                  </span>
                  <span>
                    Tasks: {doneChk}/{it.checklist.length}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
