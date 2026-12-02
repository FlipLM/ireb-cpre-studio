'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  Brain,
  CheckCircle2,
  Compass,
  FileText,
  FolderOpen,
  GitBranch,
  Layers,
  Lock,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTrack } from '@/components/TrackContext';
import { cn } from '@/lib/utils';
import type { GraphTraceStep, IngestionJob, StudyTrack, TrackCategory } from '@/types/domain';

interface IngestResultPayload {
  topicsCreated: Array<{ id: string; name: string }>;
  notesCreated: number;
  writtenToLocalVault: boolean;
  mocRelativePath: string;
  notes: Array<{
    title: string;
    topicName: string;
    docType: string;
    relativePath: string;
  }>;
  inferredTrack?: {
    title: string;
    category: TrackCategory;
    description: string;
  };
  providerUsed: string;
  trace: GraphTraceStep[];
}

const CATEGORY_LABELS: Record<TrackCategory, { label: string; badge: string }> = {
  certificacao: { label: 'Certificação', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  concurso: { label: 'Concurso Público', badge: 'bg-amber-50 text-amber-800 border-amber-200' },
  tecnologia: { label: 'Tecnologia / Dev', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  idioma: { label: 'Idiomas', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  academico: { label: 'Acadêmico', badge: 'bg-violet-50 text-violet-700 border-violet-200' },
  outro: { label: 'Personalizado', badge: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
};

export default function TrilhasPage() {
  const { tracks, activeTrackId, setActiveTrackId, refreshTracks, loadingTracks } = useTrack();

  // Modal Criar Nova Trilha (Zero Configuração Manual — 1 tela única)
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [optionalTitle, setOptionalTitle] = useState('');
  const [baseFiles, setBaseFiles] = useState<File[]>([]);
  const [baseText, setBaseText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTrack, setCreatedTrack] = useState<StudyTrack | null>(null);
  const [ingestResult, setIngestResult] = useState<IngestResultPayload | null>(null);

  // Modal Adicionar / Expandir Base para Trilha Existente
  const [ingestModalTrack, setIngestModalTrack] = useState<{ id: string; title: string } | null>(
    null
  );
  const [existingFiles, setExistingFiles] = useState<File[]>([]);
  const [existingText, setExistingText] = useState('');
  const [existingIngesting, setExistingIngesting] = useState(false);
  const [existingError, setExistingError] = useState<string | null>(null);
  const [existingResult, setExistingResult] = useState<IngestResultPayload | null>(null);
  const [existingUseQueue, setExistingUseQueue] = useState(true);
  const [queueJob, setQueueJob] = useState<IngestionJob | null>(null);
  const [queueRunning, setQueueRunning] = useState(false);
  const [queueLastStepMsg, setQueueLastStepMsg] = useState<string | null>(null);
  const queuePausedRef = useRef(false);

  const closeExistingIngestModal = () => {
    queuePausedRef.current = true;
    setQueueRunning(false);
    setQueueJob(null);
    setQueueLastStepMsg(null);
    setExistingError(null);
    setExistingResult(null);
    setIngestModalTrack(null);
  };

  const resetCreateModal = () => {
    setOptionalTitle('');
    setBaseFiles([]);
    setBaseText('');
    setError(null);
    setCreatedTrack(null);
    setIngestResult(null);
  };

  const handleAutoCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (baseFiles.length === 0 && baseText.trim().length < 60) {
      setError(
        'Envie pelo menos 1 arquivo (.pdf, .md, .txt) ou cole um conteúdo de estudo (60+ caracteres).'
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const fd = new FormData();
      if (optionalTitle.trim()) fd.append('title', optionalTitle.trim());
      if (baseText.trim()) fd.append('rawText', baseText.trim());
      for (const f of baseFiles) {
        fd.append('files', f);
      }

      const res = await fetch('/api/tracks/auto-create', {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as {
        track?: StudyTrack;
        result?: IngestResultPayload;
        error?: string;
      };
      if (!res.ok || !data.track || !data.result) {
        throw new Error(data.error || 'Erro ao criar trilha e destrinchar conteúdo.');
      }

      setCreatedTrack(data.track);
      setIngestResult(data.result);
      await refreshTracks();
      setActiveTrackId(data.track.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar trilha.');
    } finally {
      setSaving(false);
    }
  };

  const runQueueLoop = async (trackId: string, jobId: string) => {
    queuePausedRef.current = false;
    setQueueRunning(true);
    setExistingError(null);
    try {
      while (!queuePausedRef.current) {
        const stepRes = await fetch(
          `/api/tracks/${encodeURIComponent(trackId)}/ingest-queue/${encodeURIComponent(jobId)}/step`,
          { method: 'POST' }
        );
        const stepData = (await stepRes.json()) as {
          job?: IngestionJob;
          processedItem?: { chapterTitle: string } | null;
          notesInStep?: number;
          finished?: boolean;
          error?: string;
        };
        if (!stepRes.ok || !stepData.job) {
          throw new Error(stepData.error || 'Falha ao processar capítulo da fila.');
        }

        setQueueJob(stepData.job);
        if (stepData.processedItem) {
          setQueueLastStepMsg(
            `${stepData.processedItem.chapterTitle} — +${stepData.notesInStep ?? 0} nota(s) atômica(s)`
          );
        }

        if (
          stepData.finished ||
          stepData.job.status === 'completed' ||
          stepData.job.status === 'failed' ||
          !stepData.processedItem
        ) {
          if (stepData.job.status === 'completed') {
            setExistingFiles([]);
            setExistingText('');
            await refreshTracks();
          }
          break;
        }
      }
    } catch (err) {
      setExistingError(err instanceof Error ? err.message : 'Erro ao executar fila de ingestão.');
    } finally {
      setQueueRunning(false);
    }
  };

  const handleExistingIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestModalTrack) return;
    if (existingFiles.length === 0 && existingText.trim().length < 60) {
      setExistingError('Anexe um arquivo (.pdf, .md, .txt) ou cole pelo menos 60 caracteres.');
      return;
    }

    setExistingIngesting(true);
    setExistingError(null);
    setExistingResult(null);
    setQueueJob(null);
    setQueueLastStepMsg(null);
    try {
      const fd = new FormData();
      if (existingText.trim()) fd.append('rawText', existingText.trim());
      for (const f of existingFiles) {
        fd.append('files', f);
      }

      if (existingUseQueue) {
        const res = await fetch(
          `/api/tracks/${encodeURIComponent(ingestModalTrack.id)}/ingest-queue`,
          {
            method: 'POST',
            body: fd,
          }
        );
        const data = (await res.json()) as {
          job?: IngestionJob;
          error?: string;
        };
        if (!res.ok || !data.job) {
          throw new Error(data.error || 'Falha ao enfileirar apostila.');
        }
        setQueueJob(data.job);
        setExistingIngesting(false);
        await runQueueLoop(ingestModalTrack.id, data.job.id);
        return;
      }

      const res = await fetch(
        `/api/tracks/${encodeURIComponent(ingestModalTrack.id)}/ingest`,
        {
          method: 'POST',
          body: fd,
        }
      );
      const data = (await res.json()) as {
        result?: IngestResultPayload;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Falha ao destrinchar base.');
      }

      setExistingResult(data.result);
      setExistingFiles([]);
      setExistingText('');
      await refreshTracks();
    } catch (err) {
      setExistingError(err instanceof Error ? err.message : 'Erro ao destrinchar.');
    } finally {
      setExistingIngesting(false);
    }
  };

  const handleDelete = async (trackId: string, trackTitle: string) => {
    if (
      !window.confirm(
        `Excluir a trilha "${trackTitle}"? As notas e questões vinculadas no app serão removidas.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/tracks/${encodeURIComponent(trackId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        if (activeTrackId === trackId) setActiveTrackId('ireb-cpre-fl');
        await refreshTracks();
      }
    } catch {
      // ignora
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
            <Compass className="w-3.5 h-3.5" />
            Mundos de Estudo (Automático)
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            Trilhas &amp; Certificações
          </h1>
          <p className="text-sm text-zinc-600 mt-1 max-w-2xl">
            Basta jogar seus PDFs, apostilas Markdown ou colar o material de estudo. O LangGraph
            configura a trilha, organiza no Obsidian e libera o gerador de questões automaticamente.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            resetCreateModal();
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold shadow-xs transition-colors"
        >
          <Plus className="w-4 h-4" />
          Nova Trilha de Estudo
        </button>
      </div>

      {loadingTracks && tracks.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-48 rounded-2xl bg-white border border-zinc-200 animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tracks.map((track) => {
            const isSelected = activeTrackId === track.id;
            const cat = CATEGORY_LABELS[track.category] ?? CATEGORY_LABELS.outro;
            const hasBase = track.isBuiltin || Boolean(track.stats?.hasKnowledgeBase);

            return (
              <div
                key={track.id}
                className={cn(
                  'bg-white rounded-2xl border p-5 sm:p-6 flex flex-col justify-between transition-all',
                  isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/15 shadow-sm'
                    : 'border-zinc-200/90 hover:border-zinc-300'
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: track.accentColor }}
                      />
                      <span
                        className={cn(
                          'text-[11px] font-semibold px-2 py-0.5 rounded-full border',
                          cat.badge
                        )}
                      >
                        {cat.label}
                      </span>
                      {hasBase ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          Base destrinchada
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          <Lock className="w-3 h-3" />
                          Aguardando base
                        </span>
                      )}
                      {isSelected && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                          Focada agora
                        </span>
                      )}
                    </div>

                    {!track.isBuiltin && (
                      <button
                        type="button"
                        onClick={() => handleDelete(track.id, track.title)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        title="Excluir trilha"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  <h2 className="text-lg font-bold text-zinc-950 mt-3">{track.title}</h2>
                  <p className="text-xs text-zinc-600 mt-1 line-clamp-2">
                    {track.description || 'Trilha personalizada de estudos e revisão.'}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-2.5">
                      <div className="text-base font-bold text-zinc-900">
                        {track.stats?.totalQuestions ?? 0}
                      </div>
                      <div className="text-[11px] text-zinc-500">Questões</div>
                    </div>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-2.5">
                      <div className="text-base font-bold text-zinc-900">
                        {track.stats?.notesCount ?? 0}
                      </div>
                      <div className="text-[11px] text-zinc-500">Notas Cérebro</div>
                    </div>
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/70 p-2.5">
                      <div className="text-base font-bold text-zinc-900">
                        {track.stats?.accuracyPercent !== null &&
                        track.stats?.accuracyPercent !== undefined
                          ? `${track.stats.accuracyPercent}%`
                          : '—'}
                      </div>
                      <div className="text-[11px] text-zinc-500">Aproveitamento</div>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono truncate">
                    <FolderOpen className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                    <span className="truncate">{track.vaultFolder}</span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-100 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTrackId(track.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors',
                      isSelected
                        ? 'bg-indigo-600 text-white'
                        : 'bg-zinc-900 text-white hover:bg-zinc-800'
                    )}
                  >
                    {isSelected ? 'Trilha Ativa' : 'Focar nesta trilha'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIngestModalTrack({ id: track.id, title: track.title });
                      setExistingFiles([]);
                      setExistingText('');
                      setExistingError(null);
                      setExistingResult(null);
                    }}
                    className={cn(
                      'inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                      hasBase
                        ? 'border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                        : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    )}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {hasBase ? '+ Base' : 'Adicionar & Destrinchar Base'}
                  </button>

                  <Link
                    href="/cerebro"
                    onClick={() => setActiveTrackId(track.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                  >
                    <Brain className="w-3.5 h-3.5 text-violet-600" />
                    Cérebro
                  </Link>

                  {hasBase ? (
                    <Link
                      href="/gerador"
                      onClick={() => setActiveTrackId(track.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Gerar Questões
                    </Link>
                  ) : (
                    <span
                      title="Adicione e destrinche uma base de conteúdo primeiro para liberar a geração de questões."
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 bg-zinc-100 text-zinc-400 cursor-not-allowed"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      Gerar Questões
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL ÚNICO: ZERO CONFIGURAÇÃO MANUAL */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-100">
              <div>
                <h2 className="text-lg font-bold text-zinc-950">
                  {ingestResult ? 'Trilha Pronta no Segundo Cérebro' : 'Criar Nova Trilha de Estudo'}
                </h2>
                <p className="text-xs text-zinc-500">
                  {ingestResult
                    ? 'O LangGraph estruturou tudo automaticamente no Obsidian e no Supabase.'
                    : 'Sem formulários chatos: apenas envie seus arquivos ou cole o conteúdo que você quer estudar.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!ingestResult ? (
              <form onSubmit={handleAutoCreate} className="mt-5 space-y-4">
                <div>
                  <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/35 p-6 cursor-pointer transition-colors">
                    <Upload className="w-7 h-7 text-indigo-600" />
                    <span className="text-sm font-semibold text-zinc-900">
                      Arraste ou clique para enviar PDFs, apostilas Markdown ou TXT
                    </span>
                    <span className="text-xs text-zinc-500">
                      Aceita múltiplos arquivos (.pdf, .md, .txt)
                    </span>
                    <input
                      type="file"
                      multiple
                      accept=".pdf,.md,.txt,.markdown"
                      onChange={(e) => {
                        const list = Array.from(e.target.files ?? []);
                        if (list.length > 0) setBaseFiles((prev) => [...prev, ...list]);
                      }}
                      className="hidden"
                    />
                  </label>

                  {baseFiles.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {baseFiles.map((f, i) => (
                        <span
                          key={`${f.name}-${i}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-medium text-indigo-900"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {f.name}
                          <button
                            type="button"
                            onClick={() =>
                              setBaseFiles((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            className="text-indigo-500 hover:text-rose-600"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Ou cole aqui o conteúdo (apostila, edital, syllabus, documentação...)
                  </label>
                  <textarea
                    rows={6}
                    value={baseText}
                    onChange={(e) => setBaseText(e.target.value)}
                    placeholder="Cole o texto que você deseja estudar..."
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Nome da trilha{' '}
                    <span className="font-normal text-zinc-500">
                      (opcional — se deixar vazio, a IA identifica pelo conteúdo)
                    </span>
                  </label>
                  <input
                    value={optionalTitle}
                    onChange={(e) => setOptionalTitle(e.target.value)}
                    placeholder="Deixe em branco para detectar automaticamente..."
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 px-3.5 py-2.5 text-[11.5px] text-zinc-600">
                  Categoria, tópicos, persona do tutor, notas Obsidian com{' '}
                  <code>[[wikilinks]]</code> e MOC são gerados automaticamente pelo LangGraph.
                </div>

                {error && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 rounded-xl border border-zinc-200 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
                  >
                    <Sparkles className={cn('w-4 h-4', saving && 'animate-spin')} />
                    {saving
                      ? 'Analisando e destrinchando...'
                      : 'Criar Trilha & Destrinchar no Segundo Cérebro'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    {createdTrack?.title ?? ingestResult.inferredTrack?.title}
                  </div>
                  <p className="text-xs text-emerald-800">
                    {ingestResult.topicsCreated.length} tópico(s) e {ingestResult.notesCreated} nota(s)
                    atômica(s) estruturada(s) (
                    {ingestResult.writtenToLocalVault ? 'Obsidian local + Supabase' : 'Supabase'}).
                  </p>
                </div>

                <div className="max-h-44 overflow-y-auto space-y-1.5">
                  {ingestResult.notes.map((n, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900 truncate">{n.title}</div>
                        <div className="font-mono text-[10.5px] text-zinc-500 truncate">
                          {n.relativePath}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white border border-zinc-200 text-[10.5px] font-medium text-zinc-700 shrink-0">
                        {n.topicName}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-zinc-800">
                    <span className="inline-flex items-center gap-1.5">
                      <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                      Trace: track_ingestion_graph
                    </span>
                    <span className="font-mono text-[11px] text-zinc-500">
                      {ingestResult.providerUsed}
                    </span>
                  </div>
                  {ingestResult.trace.map((s, i) => (
                    <div key={i} className="text-[11.5px] flex justify-between gap-2 text-zinc-600">
                      <span>
                        <strong className="font-mono text-indigo-700">{s.node}</strong> — {s.summary}
                      </span>
                      <span className="font-mono text-zinc-400">{s.durationMs}ms</span>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateModal(false);
                      resetCreateModal();
                    }}
                    className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700"
                  >
                    Fechar
                  </button>
                  <Link
                    href="/cerebro"
                    onClick={() => {
                      if (createdTrack) setActiveTrackId(createdTrack.id);
                      setShowCreateModal(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-violet-200 bg-violet-50 text-violet-800 text-xs font-semibold hover:bg-violet-100"
                  >
                    <Brain className="w-3.5 h-3.5" />
                    Abrir no Segundo Cérebro
                  </Link>
                  <Link
                    href="/gerador"
                    onClick={() => {
                      if (createdTrack) setActiveTrackId(createdTrack.id);
                      setShowCreateModal(false);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Gerar Questões agora
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL ADICIONAR / EXPANDIR BASE DE TRILHA EXISTENTE */}
      {ingestModalTrack && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-100">
              <div>
                <h2 className="text-base font-bold text-zinc-950">
                  Destrinchar Base — {ingestModalTrack.title}
                </h2>
                <p className="text-xs text-zinc-500">
                  Envie PDFs, Markdown ou cole conteúdo para indexar em chunks (1000 chars) no
                  pgvector e destrinchar no Obsidian.
                </p>
              </div>
              <button
                type="button"
                onClick={closeExistingIngestModal}
                className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={existingIngesting || queueRunning}
                onClick={() => setExistingUseQueue(true)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left transition-colors',
                  existingUseQueue
                    ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                )}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" />
                  Fila por Capítulos
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  Apostilas grandes (sem limite), indexação 100% + pausa/retomada
                </div>
              </button>

              <button
                type="button"
                disabled={existingIngesting || queueRunning}
                onClick={() => setExistingUseQueue(false)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left transition-colors',
                  !existingUseQueue
                    ? 'border-indigo-500 bg-indigo-50/70 text-indigo-950'
                    : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                )}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  Ingestão Rápida
                </div>
                <div className="text-[11px] opacity-80 mt-0.5">
                  Execução única imediata (materiais curtos ou médios)
                </div>
              </button>
            </div>

            <form onSubmit={handleExistingIngest} className="space-y-3">
              <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-300 hover:border-indigo-400 p-4 text-xs font-semibold text-zinc-700 cursor-pointer">
                <Upload className="w-4 h-4 text-indigo-600" />
                Selecionar arquivos (.pdf, .md, .txt)
                <input
                  type="file"
                  multiple
                  accept=".pdf,.md,.txt,.markdown"
                  onChange={(e) => {
                    const list = Array.from(e.target.files ?? []);
                    if (list.length > 0) setExistingFiles((prev) => [...prev, ...list]);
                  }}
                  className="hidden"
                />
              </label>

              {existingFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {existingFiles.map((f, i) => (
                    <span
                      key={`${f.name}-${i}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 text-indigo-800 text-xs"
                    >
                      {f.name}
                      <button
                        type="button"
                        onClick={() =>
                          setExistingFiles((prev) => prev.filter((_, idx) => idx !== i))
                        }
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={5}
                value={existingText}
                onChange={(e) => setExistingText(e.target.value)}
                placeholder="Ou cole aqui o conteúdo de estudo..."
                className="w-full rounded-xl border border-zinc-300 p-3 text-sm"
              />

              {existingError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {existingError}
                </p>
              )}

              {queueJob && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-indigo-950">
                      {queueJob.status === 'completed'
                        ? 'Fila Concluída!'
                        : queueJob.status === 'failed'
                        ? 'Fila Interrompida com Erro'
                        : queueRunning
                        ? 'Processando capítulo por capítulo...'
                        : 'Fila Pausada'}
                    </div>
                    <span className="font-mono text-[11px] text-indigo-700">
                      {queueJob.completedChapters}/{queueJob.totalChapters} capítulos
                    </span>
                  </div>

                  <div className="w-full h-2 rounded-full bg-indigo-100 overflow-hidden">
                    <div
                      className={cn(
                        'h-full transition-all duration-300',
                        queueJob.status === 'completed'
                          ? 'bg-emerald-500'
                          : queueJob.status === 'failed'
                          ? 'bg-rose-500'
                          : 'bg-indigo-600'
                      )}
                      style={{
                        width: `${
                          queueJob.totalChapters > 0
                            ? Math.min(
                                100,
                                Math.round((queueJob.completedChapters / queueJob.totalChapters) * 100)
                              )
                            : 0
                        }%`,
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] text-zinc-700">
                    <div className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1.5">
                      <span className="text-zinc-500 block">Chunks RAG</span>
                      <strong className="font-mono text-zinc-900">{queueJob.totalChunks}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1.5">
                      <span className="text-zinc-500 block">Notas no Cérebro</span>
                      <strong className="font-mono text-zinc-900">{queueJob.notesCreated}</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-indigo-100 px-2.5 py-1.5">
                      <span className="text-zinc-500 block">Tamanho</span>
                      <strong className="font-mono text-zinc-900">
                        {Math.round(queueJob.totalChars / 1000)}k chars
                      </strong>
                    </div>
                  </div>

                  {queueLastStepMsg && (
                    <div className="text-[11px] text-indigo-900 truncate">{queueLastStepMsg}</div>
                  )}

                  {queueJob.status !== 'completed' && queueJob.status !== 'failed' && (
                    <div className="flex items-center gap-2 pt-1">
                      {queueRunning ? (
                        <button
                          type="button"
                          onClick={() => {
                            queuePausedRef.current = true;
                            setQueueRunning(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Pausar Fila
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => runQueueLoop(ingestModalTrack.id, queueJob.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Retomar Fila
                        </button>
                      )}
                    </div>
                  )}

                  {queueJob.status === 'completed' && (
                    <div className="flex flex-wrap gap-3 pt-1">
                      <Link
                        href="/gerador"
                        onClick={() => {
                          setActiveTrackId(ingestModalTrack.id);
                          closeExistingIngestModal();
                        }}
                        className="font-semibold text-indigo-700 underline"
                      >
                        Ir para Gerador de Questões →
                      </Link>
                      <Link
                        href="/rag-lab"
                        onClick={() => {
                          setActiveTrackId(ingestModalTrack.id);
                          closeExistingIngestModal();
                        }}
                        className="font-semibold text-emerald-700 underline"
                      >
                        Otimizar RAG &amp; Ver BI →
                      </Link>
                    </div>
                  )}
                </div>
              )}

              {existingResult && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 space-y-1">
                  <div className="font-bold">
                    Base destrinchada! +{existingResult.notesCreated} notas e{' '}
                    {existingResult.topicsCreated.length} tópicos salvos.
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Link
                      href="/gerador"
                      onClick={() => {
                        setActiveTrackId(ingestModalTrack.id);
                        closeExistingIngestModal();
                      }}
                      className="font-semibold text-indigo-700 underline"
                    >
                      Ir para Gerador de Questões →
                    </Link>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeExistingIngestModal}
                  className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={existingIngesting || queueRunning}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Sparkles
                    className={cn('w-3.5 h-3.5', (existingIngesting || queueRunning) && 'animate-spin')}
                  />
                  {existingIngesting
                    ? 'Enfileirando...'
                    : queueRunning
                    ? 'Processando fila...'
                    : existingUseQueue
                    ? 'Enfileirar e Processar Capítulos'
                    : 'Destrinchar e Salvar Base'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
