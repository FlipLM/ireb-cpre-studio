'use client';

import { useState } from 'react';
import {
  BookOpenCheck,
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  GitBranch,
  Layers,
  Lightbulb,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { A2UISurfaceRenderer } from '@/components/a2ui/A2UISurfaceRenderer';
import type { A2UIActionCall } from '@/lib/a2ui/catalog';
import { cn } from '@/lib/utils';
import type { AIExplanationWithTrace } from '@/types/domain';

interface QuestionTutorPanelProps {
  questionCodigo: string;
  trackId?: string;
  originalExplanation: string;
  aiExplanation: AIExplanationWithTrace | null;
  onAiExplanationLoaded: (record: AIExplanationWithTrace) => void;
}

export function QuestionTutorPanel({
  questionCodigo,
  trackId,
  originalExplanation,
  aiExplanation,
  onAiExplanationLoaded,
}: QuestionTutorPanelProps) {
  const [loading, setLoading] = useState(false);
  const [distilling, setDistilling] = useState(false);
  const [distilledMsg, setDistilledMsg] = useState<string | null>(null);
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);
  const [renderMode, setRenderMode] = useState<'a2ui' | 'classic'>('a2ui');
  const [showTrace, setShowTrace] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async (forceRegenerate = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/questions/${encodeURIComponent(questionCodigo)}/tutor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceRegenerate }),
      });
      const data = (await res.json()) as {
        explanation?: AIExplanationWithTrace;
        error?: string;
      };
      if (!res.ok || !data.explanation) {
        throw new Error(data.error || 'Não foi possível gerar explicação complementar.');
      }
      onAiExplanationLoaded(data.explanation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar tutor.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToObsidian = async () => {
    setDistilling(true);
    setDistilledMsg(null);
    setError(null);
    try {
      const res = await fetch('/api/brain/distill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: trackId ?? 'ireb-cpre-fl',
          mode: 'from_question_error',
          questionCodigo,
        }),
      });
      const data = (await res.json()) as {
        result?: { title: string; relativePath: string; writtenToLocalVault: boolean };
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Falha ao salvar nota no Segundo Cérebro.');
      }
      setDistilledMsg(
        `Nota "${data.result.title}" salva em ${data.result.relativePath}${
          data.result.writtenToLocalVault ? ' (Vault local + Supabase)' : ' (Supabase)'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar no Segundo Cérebro.');
    } finally {
      setDistilling(false);
    }
  };

  const handleA2UIAction = async (action: A2UIActionCall, actionId?: string) => {
    setError(null);
    setActionPendingId(actionId ?? action['@call']);
    try {
      if (action['@call'] === 'regenerate_tutor') {
        await handleGenerate(true);
        return;
      }

      if (action['@call'] === 'save_to_second_brain') {
        const { trackId: actionTrackId, title, docType, tags, wikilinks, bodyMarkdown } =
          action.params;
        const res = await fetch('/api/brain/documents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackId: actionTrackId || trackId || 'ireb-cpre-fl',
            title,
            docType,
            tags,
            wikilinks,
            bodyMarkdown,
          }),
        });
        const data = (await res.json()) as {
          document?: { title: string; relativePath: string };
          error?: string;
        };
        if (!res.ok || !data.document) {
          throw new Error(data.error || 'Falha ao salvar nota no Segundo Cérebro.');
        }
        setDistilledMsg(
          `Nota "${data.document.title}" salva no Segundo Cérebro (Supabase) com ${tags.length} tags e ${wikilinks.length} wikilinks.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao executar ação A2UI.');
    } finally {
      setActionPendingId(null);
    }
  };

  const hasA2UISurface = Boolean(
    aiExplanation?.a2uiMessages && aiExplanation.a2uiMessages.length > 0
  );
  const showA2UIMode = hasA2UISurface && renderMode === 'a2ui';

  return (
    <div className="space-y-4">
      {/* 1. Explicação Original — sempre preservada intacta */}
      <section className="bg-white rounded-2xl border border-zinc-200/90 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <BookOpenCheck className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-semibold text-zinc-900">Explicação original</h3>
          </div>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600">
            Fonte oficial
          </span>
        </div>
        <p className="text-[15px] leading-relaxed text-zinc-800 whitespace-pre-line">
          {originalExplanation || 'Nenhuma explicação original cadastrada nesta questão.'}
        </p>
      </section>

      {/* 2. Conteúdo Complementar — LangGraph Tutor + Obsidian */}
      <section className="bg-white rounded-2xl border border-indigo-200/70 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-zinc-900">
              Tutor LangGraph{' '}
              <span className="font-normal text-zinc-500">(RAG + Auto-Auditoria)</span>
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={distilling}
              onClick={handleSaveToObsidian}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-violet-200 bg-violet-50/70 text-violet-700 hover:bg-violet-100/80 disabled:opacity-50 transition-colors"
            >
              <Brain className={`w-3.5 h-3.5 ${distilling ? 'animate-pulse' : ''}`} />
              {distilling ? 'Destilando...' : 'Salvar erro no Segundo Cérebro'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleGenerate(Boolean(aiExplanation))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100/80 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              {aiExplanation ? 'Atualizar análise' : 'Gerar explicação complementar'}
            </button>
          </div>
        </div>

        <p className="text-xs text-zinc-500 mt-1.5">
          Grafo multi-etapa (diagnóstico → busca no Segundo Cérebro → explicação → auditoria de gabarito).
        </p>

        {distilledMsg && (
          <p className="mt-3 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{distilledMsg}</span>
          </p>
        )}

        {error && (
          <p className="mt-3 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {aiExplanation && (
          <div className="mt-4 space-y-4 pt-4 border-t border-zinc-100 text-sm text-zinc-800">
            {hasA2UISurface && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500">
                  Modo de visualização da explicação:
                </span>
                <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setRenderMode('a2ui')}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                      renderMode === 'a2ui'
                        ? 'bg-white text-indigo-700 shadow-2xs border border-indigo-200/80'
                        : 'text-zinc-600 hover:text-zinc-900'
                    )}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Interface A2UI
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenderMode('classic')}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                      renderMode === 'classic'
                        ? 'bg-white text-zinc-900 shadow-2xs border border-zinc-200'
                        : 'text-zinc-600 hover:text-zinc-900'
                    )}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Texto clássico
                  </button>
                </div>
              </div>
            )}

            {showA2UIMode && aiExplanation.a2uiMessages ? (
              <A2UISurfaceRenderer
                messages={aiExplanation.a2uiMessages}
                diagnosis={aiExplanation.diagnosis}
                onAction={handleA2UIAction}
                actionPendingId={actionPendingId}
                savedNoteConfirm={distilledMsg}
              />
            ) : (
              <>
                {aiExplanation.diagnosis && (
                  <div className="text-xs font-medium text-indigo-800 bg-indigo-50/60 border border-indigo-100 rounded-lg px-3 py-2">
                    {aiExplanation.diagnosis}
                  </div>
                )}

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-indigo-700 mb-1.5">
                    Entenda o conceito
                  </h4>
                  <p className="leading-relaxed whitespace-pre-line">{aiExplanation.conceptSummary}</p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-600 mb-1.5">
                    Por que as outras alternativas estão incorretas?
                  </h4>
                  <p className="leading-relaxed whitespace-pre-line text-zinc-700">
                    {aiExplanation.distractorsAnalysis}
                  </p>
                </div>

                <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3.5 flex items-start gap-2.5">
                  <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-amber-900 mb-0.5">
                      Dica para memorizar
                    </div>
                    <p className="text-xs leading-relaxed text-amber-900/90">
                      {aiExplanation.memoryTip}
                    </p>
                  </div>
                </div>

                <div className="text-xs text-zinc-600 bg-zinc-50 rounded-xl border border-zinc-200/70 p-3.5">
                  <strong className="text-zinc-800">Aplicação prática:</strong>{' '}
                  {aiExplanation.practicalExample}
                </div>

                {aiExplanation.sources && aiExplanation.sources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-medium text-zinc-500">Fontes RAG:</span>
                    {aiExplanation.sources.map((src, i) => (
                      <span
                        key={`${src.title}-${i}`}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-200/80"
                      >
                        {src.title} [{src.docType}]
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}

            {aiExplanation.trace && aiExplanation.trace.length > 0 && (
              <div className="border-t border-zinc-100 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTrace((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900"
                >
                  <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                  Raciocínio do LangGraph ({aiExplanation.trace.length} nós)
                  {showTrace ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {showTrace && (
                  <div className="mt-2 space-y-1.5 bg-zinc-50 rounded-xl p-3 border border-zinc-200/70">
                    {aiExplanation.trace.map((step, idx) => (
                      <div key={`${step.node}-${idx}`} className="text-xs flex items-start justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-indigo-700">{step.node}</span>{' '}
                          <span className="text-zinc-600">— {step.summary}</span>
                        </div>
                        <span className="font-mono text-[10.5px] text-zinc-400 shrink-0">
                          {step.durationMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="text-[11px] text-zinc-400">
              Origem complementar: <span className="font-mono">{aiExplanation.provider}</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
