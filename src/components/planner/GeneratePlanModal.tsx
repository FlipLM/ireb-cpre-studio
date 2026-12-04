'use client';

import { useState } from 'react';
import { CalendarPlus, Loader2, Sparkles, X } from 'lucide-react';
import type { PlannerPriority } from '@/lib/planner/types';
import { getTodayIsoLocal } from './planner-ui';

interface GeneratePlanModalProps {
  open: boolean;
  trackId: string;
  trackTitle: string;
  onClose: () => void;
  onGenerated: () => Promise<void>;
}

export function GeneratePlanModal({
  open,
  trackId,
  trackTitle,
  onClose,
  onGenerated,
}: GeneratePlanModalProps) {
  const [startDate, setStartDate] = useState(getTodayIsoLocal());
  const [durationDays, setDurationDays] = useState(30);
  const [dailyMinutes, setDailyMinutes] = useState(90);
  const [focusNotes, setFocusNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/planner/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId,
          startDate,
          durationDays,
          dailyMinutes,
          focusNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Falha ao gerar cronograma.');
      }
      await onGenerated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro inesperado.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-zinc-900">
              Gerar / Replanejar Cronograma — {trackTitle}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-zinc-200/70">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Início</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Duração (dias)</label>
              <input
                type="number"
                min={7}
                max={60}
                value={durationDays}
                onChange={(e) => setDurationDays(Number(e.target.value))}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Minutos / dia</label>
              <input
                type="number"
                min={30}
                max={360}
                step={15}
                value={dailyMinutes}
                onChange={(e) => setDailyMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Foco / Observações (opcional)
            </label>
            <textarea
              rows={3}
              value={focusNotes}
              onChange={(e) => setFocusNotes(e.target.value)}
              placeholder={
                trackId === 'ireb-cpre-fl'
                  ? 'Deixe em branco com 30 dias para usar o Plano Oficial CPRE-FL com todos os 9 PDFs e referências!'
                  : 'Ex.: Priorizar Direito Administrativo e Português; incluir revisão a cada 7 dias...'
              }
              className="w-full rounded-xl border border-zinc-200 p-3 text-sm"
            />
          </div>

          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-950">
            Isso criará um novo cronograma ativo para <strong>{trackTitle}</strong> (o anterior fica arquivado).
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Gerando plano...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Gerar Cronograma
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CreateCardModalProps {
  open: boolean;
  trackId: string;
  planId?: string;
  onClose: () => void;
  onCreated: () => Promise<void>;
}

export function CreateCardModal({
  open,
  trackId,
  planId,
  onClose,
  onCreated,
}: CreateCardModalProps) {
  const [title, setTitle] = useState('');
  const [unitLabel, setUnitLabel] = useState('Módulo Extra');
  const [scheduledDate, setScheduledDate] = useState(getTodayIsoLocal());
  const [priority, setPriority] = useState<PlannerPriority>('normal');
  const [targetQuestions, setTargetQuestions] = useState(15);
  const [estimatedMinutes, setEstimatedMinutes] = useState(90);
  const [objective, setObjective] = useState('');
  const [explanationMd, setExplanationMd] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/planner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_item',
          item: {
            trackId,
            ...(planId ? { planId } : {}),
            scheduledDate,
            unitLabel,
            title,
            objective,
            priority,
            estimatedMinutes,
            targetQuestions,
            explanationMd,
            videos: videoUrl.trim()
              ? [{ title: `Videoaula: ${title}`, url: videoUrl.trim(), lang: 'PT-BR' }]
              : [],
            references: [],
            checklist: [
              { id: 'c1', text: 'Ler resumo/explicação teórica', done: false },
              { id: 'c2', text: 'Assistir à videoaula de apoio', done: false },
              { id: 'c3', text: `Resolver ${targetQuestions} questões sem auxílio`, done: false },
            ],
            notes: '',
          },
        }),
      });
      if (!res.ok) throw new Error('Falha ao criar card');
      setTitle('');
      setObjective('');
      setExplanationMd('');
      setVideoUrl('');
      await onCreated();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/50 backdrop-blur-[2px] p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
          <div className="flex items-center gap-2">
            <CalendarPlus className="w-5 h-5 text-indigo-600" />
            <h3 className="text-base font-bold text-zinc-900">Novo Card de Estudo</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-zinc-200/70">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">Título do Card</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Diagrama de Atividades (Fork vs Join) + 15 questões"
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Unidade / Matéria</label>
              <input
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Data</label>
              <input
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Prioridade</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PlannerPriority)}
                className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm bg-white"
              >
                <option value="critical">Crítico</option>
                <option value="high">Alta</option>
                <option value="normal">Normal</option>
                <option value="light">Leve</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Questões</label>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={targetQuestions}
                  onChange={(e) => setTargetQuestions(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 px-2.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Minutos</label>
                <input
                  type="number"
                  min={10}
                  max={480}
                  value={estimatedMinutes}
                  onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 px-2.5 py-2 text-sm"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">Objetivo</label>
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="O que você precisa dominar nesse bloco?"
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Link de Videoaula (opcional)
            </label>
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Explicação / Resumo (Markdown, opcional)
            </label>
            <textarea
              rows={3}
              value={explanationMd}
              onChange={(e) => setExplanationMd(e.target.value)}
              placeholder="## Pontos principais..."
              className="w-full rounded-xl border border-zinc-200 p-2.5 text-xs font-mono"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-sm font-semibold text-zinc-700"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Criando...' : 'Criar Card'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
