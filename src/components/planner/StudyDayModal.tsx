'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  PlannerChecklistItem,
  PlannerPriority,
  PlannerReference,
  PlannerStatus,
  PlannerVideo,
  StudyPlanItem,
} from '@/lib/planner/types';
import { cn } from '@/lib/utils';
import { MarkdownStudyView } from './MarkdownStudyView';
import {
  extractYouTubeEmbedUrl,
  formatDateFullBR,
  PRACTICE_MODE_LABELS,
  PRIORITY_META,
  resolvePracticeTarget,
  STATUS_META,
} from './planner-ui';

interface StudyDayModalProps {
  item: StudyPlanItem | null;
  onClose: () => void;
  onUpdateItem: (itemId: string, patch: Record<string, unknown>) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

type ModalTab = 'checklist' | 'explanation' | 'videos' | 'edit';

export function StudyDayModal({
  item,
  onClose,
  onUpdateItem,
  onDeleteItem,
}: StudyDayModalProps) {
  const [tab, setTab] = useState<ModalTab>('checklist');
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [activeEmbedUrl, setActiveEmbedUrl] = useState<string | null>(null);

  // Edit form states
  const [editTitle, setEditTitle] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editObjective, setEditObjective] = useState('');
  const [editPriority, setEditPriority] = useState<PlannerPriority>('normal');
  const [editTargetQ, setEditTargetQ] = useState(15);
  const [editEstMin, setEditEstMin] = useState(90);
  const [editExplanation, setEditExplanation] = useState('');
  const [editVideos, setEditVideos] = useState<PlannerVideo[]>([]);
  const [editRefs, setEditRefs] = useState<PlannerReference[]>([]);
  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [newRefLabel, setNewRefLabel] = useState('');
  const [newRefUrl, setNewRefUrl] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTab('checklist');
    setNotes(item.notes);
    setActiveEmbedUrl(null);
    setEditTitle(item.title);
    setEditUnit(item.unitLabel);
    setEditDate(item.scheduledDate);
    setEditObjective(item.objective);
    setEditPriority(item.priority);
    setEditTargetQ(item.targetQuestions);
    setEditEstMin(item.estimatedMinutes);
    setEditExplanation(item.explanationMd);
    setEditVideos(item.videos);
    setEditRefs(item.references);
    setConfirmDelete(false);
  }, [item]);

  if (!item) return null;

  const statusMeta = STATUS_META[item.status];
  const prioMeta = PRIORITY_META[item.priority];
  const practiceCta = resolvePracticeTarget(item);
  const doneCount = item.checklist.filter((c) => c.done).length;

  const toggleChecklist = async (chkId: string) => {
    const nextChecklist: PlannerChecklistItem[] = item.checklist.map((c) =>
      c.id === chkId ? { ...c, done: !c.done } : c
    );
    const allDone = nextChecklist.length > 0 && nextChecklist.every((c) => c.done);
    const anyDone = nextChecklist.some((c) => c.done);
    const nextStatus: PlannerStatus = allDone
      ? 'done'
      : anyDone && item.status === 'todo'
      ? 'in_progress'
      : item.status;

    await onUpdateItem(item.id, {
      checklist: nextChecklist,
      ...(nextStatus !== item.status ? { status: nextStatus } : {}),
    });
  };

  const handleSaveNotes = async () => {
    setSavingNotes(true);
    try {
      await onUpdateItem(item.id, { notes });
    } finally {
      setSavingNotes(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      await onUpdateItem(item.id, {
        title: editTitle.trim(),
        unitLabel: editUnit.trim(),
        scheduledDate: editDate,
        objective: editObjective.trim(),
        priority: editPriority,
        targetQuestions: Number(editTargetQ) || 0,
        estimatedMinutes: Number(editEstMin) || 60,
        explanationMd: editExplanation,
        videos: editVideos,
        references: editRefs,
      });
      setTab('explanation');
    } finally {
      setSavingEdit(false);
    }
  };

  const addVideoInline = () => {
    if (!newVideoTitle.trim() || !newVideoUrl.trim()) return;
    setEditVideos((prev) => [
      ...prev,
      { title: newVideoTitle.trim(), url: newVideoUrl.trim(), lang: 'PT-BR' },
    ]);
    setNewVideoTitle('');
    setNewVideoUrl('');
  };

  const addRefInline = () => {
    if (!newRefLabel.trim() || !newRefUrl.trim()) return;
    setEditRefs((prev) => [
      ...prev,
      { label: newRefLabel.trim(), url: newRefUrl.trim(), sourceType: 'official' },
    ]);
    setNewRefLabel('');
    setNewRefUrl('');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/50 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="relative w-full max-w-4xl max-h-[94vh] sm:max-h-[90vh] bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-zinc-200 bg-zinc-50/80 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-semibold">
                <Calendar className="w-3 h-3" />
                Dia {item.dayNumber} &bull; {formatDateFullBR(item.scheduledDate)}
              </span>
              {item.unitLabel && (
                <span className="px-2 py-0.5 rounded-full bg-zinc-200/70 text-zinc-800 font-medium">
                  {item.unitLabel}
                </span>
              )}
              <span className={cn('px-2 py-0.5 rounded-full border font-medium', prioMeta.badgeClass)}>
                {prioMeta.label}
              </span>
              <span className={cn('px-2 py-0.5 rounded-full border font-medium', statusMeta.badgeClass)}>
                {statusMeta.label}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-zinc-900 leading-snug">
              {item.title}
            </h2>
            {item.objective && (
              <p className="text-xs sm:text-sm text-zinc-600 line-clamp-2">{item.objective}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 shrink-0"
            aria-label="Fechar detalhes do dia"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-4 sm:px-6 border-b border-zinc-200 bg-white flex items-center gap-1 overflow-x-auto shrink-0">
          {[
            { id: 'checklist' as const, label: `Checklist & Prática (${doneCount}/${item.checklist.length})`, icon: CheckCircle2 },
            { id: 'explanation' as const, label: 'Explicação & PDF', icon: BookOpen },
            { id: 'videos' as const, label: `Videoaulas & Refs (${item.videos.length})`, icon: Video },
            { id: 'edit' as const, label: 'Editar Card', icon: Pencil },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors',
                  active
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-zinc-500 hover:text-zinc-900'
                )}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {tab === 'checklist' && (
            <div className="space-y-5">
              {/* Status switcher + Action CTA */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    Mover Card no Kanban
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(['todo', 'in_progress', 'review', 'done'] as PlannerStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void onUpdateItem(item.id, { status: st })}
                        className={cn(
                          'px-2 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                          item.status === st
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                        )}
                      >
                        {STATUS_META[st].shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5 flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between text-xs text-indigo-900 font-medium">
                    <span>{PRACTICE_MODE_LABELS[item.practiceMode]}</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {item.estimatedMinutes} min &bull; ≤ {item.targetSecondsPerQ}s/q
                    </span>
                  </div>
                  {practiceCta.external ? (
                    <a
                      href={practiceCta.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
                    >
                      {practiceCta.label}
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  ) : (
                    <Link
                      href={practiceCta.href}
                      onClick={onClose}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition-colors"
                    >
                      {practiceCta.label}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              </div>

              {/* Regra anti-IA antes de responder */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                <strong>Regra de Ouro:</strong> Leia primeiro a aba <em>Explicação &amp; PDF</em>, assista à videoaula e só então resolva as questões{' '}
                <strong>sozinho e cronometrado (sem consultar IA antes de marcar)</strong>.
              </div>

              {/* Checklist */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-zinc-900">
                  Passo a Passo Planejado do Dia
                </h3>
                <div className="space-y-2">
                  {item.checklist.map((chk) => (
                    <button
                      key={chk.id}
                      type="button"
                      onClick={() => void toggleChecklist(chk.id)}
                      className={cn(
                        'w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-colors',
                        chk.done
                          ? 'border-emerald-200 bg-emerald-50/60 text-zinc-500'
                          : 'border-zinc-200 bg-white hover:border-indigo-300 text-zinc-900'
                      )}
                    >
                      {chk.done ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
                      )}
                      <span className={cn('text-sm leading-snug', chk.done && 'line-through')}>
                        {chk.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Notas rápidas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-bold text-zinc-900">
                    Anotações &amp; Erros do Dia
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleSaveNotes()}
                    disabled={savingNotes}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingNotes ? 'Salvando...' : 'Salvar notas'}
                  </button>
                </div>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  placeholder="Registre aqui acertos, tempo médio/questão e os conceitos que confundiu..."
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/60 p-3 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                />
              </div>
            </div>
          )}

          {tab === 'explanation' && (
            <div className="space-y-4">
              {item.pdfUrl && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-zinc-900 truncate">
                        Material Didático em PDF Disponível
                      </div>
                      <div className="text-xs text-zinc-600 truncate">{item.pdfUrl}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={item.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Abrir PDF
                    </a>
                    <a
                      href={item.pdfUrl}
                      download
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Baixar
                    </a>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
                <MarkdownStudyView markdown={item.explanationMd} />
              </div>
            </div>
          )}

          {tab === 'videos' && (
            <div className="space-y-5">
              {/* Video player embutido opcional */}
              {activeEmbedUrl && (
                <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-black aspect-video">
                  <iframe
                    src={activeEmbedUrl}
                    title="Player de Videoaula"
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                  <Video className="w-4 h-4 text-indigo-600" />
                  Videoaulas Recomendadas (Assistir Antes das Questões)
                </h3>
                {item.videos.length === 0 ? (
                  <p className="text-sm text-zinc-500">Nenhuma videoaula vinculada a este card ainda.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5">
                    {item.videos.map((v, idx) => {
                      const embedUrl = extractYouTubeEmbedUrl(v.url);
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[11px] font-semibold">
                                {v.lang}
                              </span>
                              <span className="text-sm font-semibold text-zinc-900 truncate">
                                {v.title}
                              </span>
                            </div>
                            <div className="text-xs text-zinc-500 truncate">{v.url}</div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {embedUrl && (
                              <button
                                type="button"
                                onClick={() => setActiveEmbedUrl(embedUrl)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                <Play className="w-3.5 h-3.5" />
                                Assistir aqui
                              </button>
                            )}
                            <a
                              href={v.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Abrir no YouTube
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-emerald-600" />
                  Referências ao Material Original
                </h3>
                {item.references.length === 0 ? (
                  <p className="text-sm text-zinc-500">Nenhuma referência cadastrada.</p>
                ) : (
                  <div className="space-y-2">
                    {item.references.map((r, idx) => (
                      <a
                        key={idx}
                        href={r.url}
                        target={r.url.startsWith('/') ? undefined : '_blank'}
                        rel={r.url.startsWith('/') ? undefined : 'noopener noreferrer'}
                        className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white p-3 hover:border-indigo-300 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-zinc-900">{r.label}</div>
                          <div className="text-xs text-zinc-500 truncate">{r.url}</div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-zinc-400 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'edit' && (
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">Título</label>
                  <input
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Unidade / Disciplina
                  </label>
                  <input
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Data Agendada
                  </label>
                  <input
                    type="date"
                    required
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Prioridade
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as PlannerPriority)}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm bg-white"
                  >
                    <option value="critical">Crítico</option>
                    <option value="high">Alta</option>
                    <option value="normal">Normal</option>
                    <option value="light">Leve</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Meta de Questões
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={editTargetQ}
                    onChange={(e) => setEditTargetQ(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Tempo Estimado (min)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={480}
                    value={editEstMin}
                    onChange={(e) => setEditEstMin(Number(e.target.value))}
                    className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Objetivo</label>
                <textarea
                  rows={2}
                  value={editObjective}
                  onChange={(e) => setEditObjective(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Explicação Didática (Markdown)
                </label>
                <textarea
                  rows={6}
                  value={editExplanation}
                  onChange={(e) => setEditExplanation(e.target.value)}
                  className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-xs font-mono"
                />
              </div>

              {/* Adicionar Videoaula */}
              <div className="rounded-xl border border-zinc-200 p-3 space-y-2">
                <div className="text-xs font-semibold text-zinc-800">Adicionar Videoaula</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    placeholder="Título da aula"
                    value={newVideoTitle}
                    onChange={(e) => setNewVideoTitle(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    placeholder="https://www.youtube.com/..."
                    value={newVideoUrl}
                    onChange={(e) => setNewVideoUrl(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addVideoInline}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </div>
              </div>

              {/* Adicionar Referência */}
              <div className="rounded-xl border border-zinc-200 p-3 space-y-2">
                <div className="text-xs font-semibold text-zinc-800">Adicionar Referência</div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    placeholder="Nome da referência / documento"
                    value={newRefLabel}
                    onChange={(e) => setNewRefLabel(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    placeholder="URL ou caminho"
                    value={newRefUrl}
                    onChange={(e) => setNewRefUrl(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addRefInline}
                    className="inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir card
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onDeleteItem(item.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    Confirmar exclusão definitiva
                  </button>
                )}

                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {savingEdit ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
