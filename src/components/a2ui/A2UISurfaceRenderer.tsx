'use client';

import { useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  GraduationCap,
  Layers,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  applyA2UIMessages,
  resolveA2UIBinding,
  type A2UIActionCall,
  type A2UIComponent,
  type A2UIDistractorItem,
  type A2UIEvidenceSourceItem,
  type A2UIMessage,
  type A2UIMiniQuizItem,
  type A2UINotePreview,
} from '@/lib/a2ui/catalog';
import { cn } from '@/lib/utils';

interface A2UISurfaceRendererProps {
  messages: A2UIMessage[];
  diagnosis?: string | null;
  onAction: (action: A2UIActionCall, actionId?: string) => Promise<void> | void;
  actionPendingId?: string | null;
  savedNoteConfirm?: string | null;
}

function ComparisonCardView({
  component,
  dataModel,
}: {
  component: Extract<A2UIComponent, { component: 'ComparisonCard' }>;
  dataModel: Record<string, unknown>;
}) {
  const officialTitle = resolveA2UIBinding<string>(component.officialTitle, dataModel, 'Base Oficial');
  const officialRule = resolveA2UIBinding<string>(component.officialRule, dataModel, '');
  const officialSource = resolveA2UIBinding<string>(component.officialSource, dataModel, '');
  const academicTitle = resolveA2UIBinding<string>(component.academicTitle, dataModel, 'Complemento Acadêmico');
  const academicSummary = resolveA2UIBinding<string>(component.academicSummary, dataModel, '');
  const academicCitation = resolveA2UIBinding<string | null>(component.academicCitation, dataModel, null);
  const academicLocator = resolveA2UIBinding<string | null>(component.academicLocator, dataModel, null);
  const academicLicense = resolveA2UIBinding<string | null>(component.academicLicense, dataModel, null);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* Coluna 1 — Base Oficial / Regra da Prova */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 flex flex-col justify-between gap-2.5">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              Base Oficial • Regra da Prova
            </span>
          </div>
          <h4 className="text-sm font-bold text-zinc-900 mb-1.5">{officialTitle}</h4>
          <p className="text-xs sm:text-[13px] leading-relaxed text-zinc-700 whitespace-pre-line">
            {officialRule}
          </p>
        </div>
        {officialSource && (
          <div className="pt-2 border-t border-emerald-200/60 text-[11px] font-medium text-emerald-800">
            Fonte: {officialSource}
          </div>
        )}
      </div>

      {/* Coluna 2 — Complemento Acadêmico */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 flex flex-col justify-between gap-2.5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-800 bg-indigo-100/80 px-2 py-0.5 rounded-full">
              <GraduationCap className="w-3.5 h-3.5" />
              Complemento Acadêmico
            </span>
            {academicLocator && academicLocator !== 'localizador indisponível' && (
              <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-800">
                {academicLocator}
              </span>
            )}
          </div>
          <h4 className="text-sm font-bold text-zinc-900 mb-1.5">{academicTitle}</h4>
          <p className="text-xs sm:text-[13px] leading-relaxed text-zinc-700 whitespace-pre-line">
            {academicSummary}
          </p>
        </div>
        {(academicCitation || academicLicense) && (
          <div className="pt-2 border-t border-indigo-200/60 text-[11px] text-indigo-900/80 space-y-0.5">
            {academicCitation && <div className="line-clamp-2">{academicCitation}</div>}
            {academicLicense && (
              <div className="font-mono text-[10.5px] text-indigo-700">Licença: {academicLicense}</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function DistractorMatrixView({
  component,
  dataModel,
}: {
  component: Extract<A2UIComponent, { component: 'DistractorMatrix' }>;
  dataModel: Record<string, unknown>;
}) {
  const correctKeys = resolveA2UIBinding<string[]>(component.correctKeys, dataModel, []);
  const items = resolveA2UIBinding<A2UIDistractorItem[]>(component.items, dataModel, []);
  const [expanded, setExpanded] = useState(true);

  if (items.length === 0) return null;

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3.5 space-y-2.5">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2">
          <BookOpenCheck className="w-4 h-4 text-zinc-700" />
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-700">
            Matriz de Alternativas (Gabarito: {correctKeys.join(', ')})
          </span>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-zinc-500" />
        ) : (
          <ChevronDown className="w-4 h-4 text-zinc-500" />
        )}
      </button>

      {expanded && (
        <div className="grid grid-cols-1 gap-2">
          {items.map((item) => (
            <div
              key={item.key}
              className={cn(
                'rounded-lg border px-3 py-2 text-xs',
                item.isCorrect
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : 'border-rose-200/70 bg-white text-zinc-700'
              )}
            >
              <div className="flex items-start gap-2">
                <span
                  className={cn(
                    'shrink-0 font-mono font-bold px-1.5 py-0.5 rounded text-[11px]',
                    item.isCorrect
                      ? 'bg-emerald-600 text-white'
                      : 'bg-rose-100 text-rose-800'
                  )}
                >
                  {item.key}
                </span>
                <div className="space-y-0.5">
                  <div className="font-medium text-zinc-900">{item.text}</div>
                  <div
                    className={cn(
                      'text-[11.5px]',
                      item.isCorrect ? 'text-emerald-800 font-medium' : 'text-zinc-600'
                    )}
                  >
                    {item.reason}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MiniQuizCardView({
  component,
  dataModel,
}: {
  component: Extract<A2UIComponent, { component: 'MiniQuizCard' }>;
  dataModel: Record<string, unknown>;
}) {
  const title = resolveA2UIBinding<string>(component.title, dataModel, 'Mini-quiz de verificação');
  const items = resolveA2UIBinding<A2UIMiniQuizItem[]>(component.items, dataModel, []);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  if (items.length === 0) return null;

  const answeredCount = items.filter((item) => Boolean(answers[item.id])).length;
  const correctCount = items.filter(
    (item) => answers[item.id] && answers[item.id].toUpperCase() === item.correctKey.toUpperCase()
  ).length;

  return (
    <div className="rounded-xl border border-violet-200 bg-gradient-to-b from-violet-50/50 to-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-violet-600" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-violet-900">{title}</h4>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
            {answeredCount === 0
              ? `${items.length} verificações`
              : `${correctCount}/${items.length} acertos`}
          </span>
          {answeredCount > 0 && (
            <button
              type="button"
              onClick={() => setAnswers({})}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-700 hover:text-violet-900"
            >
              <RotateCcw className="w-3 h-3" />
              Refazer
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {items.map((item, idx) => {
          const picked = answers[item.id];
          const isAnswered = Boolean(picked);
          const isRight = picked?.toUpperCase() === item.correctKey.toUpperCase();

          return (
            <div
              key={item.id}
              className="rounded-xl border border-violet-200/70 bg-white p-3 space-y-2"
            >
              <div className="text-xs font-semibold text-zinc-900">
                {idx + 1}. {item.prompt}
              </div>

              <div className="space-y-1.5">
                {item.options.map((opt) => {
                  const isPicked = picked === opt.key;
                  const isCorrectOpt = opt.key.toUpperCase() === item.correctKey.toUpperCase();
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => setAnswers((prev) => ({ ...prev, [item.id]: opt.key }))}
                      className={cn(
                        'w-full text-left rounded-lg border px-2.5 py-2 text-xs transition-colors flex items-start gap-2',
                        !isAnswered &&
                          'border-zinc-200 hover:border-violet-400 hover:bg-violet-50/40 text-zinc-800',
                        isAnswered &&
                          isCorrectOpt &&
                          'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium',
                        isAnswered &&
                          isPicked &&
                          !isCorrectOpt &&
                          'border-rose-300 bg-rose-50 text-rose-900',
                        isAnswered &&
                          !isPicked &&
                          !isCorrectOpt &&
                          'border-zinc-100 bg-zinc-50/50 text-zinc-400'
                      )}
                    >
                      <span className="font-mono font-bold shrink-0">{opt.key})</span>
                      <span className="flex-1">{opt.text}</span>
                      {isAnswered && isCorrectOpt && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      {isAnswered && isPicked && !isCorrectOpt && (
                        <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>

              {isAnswered && (
                <div
                  className={cn(
                    'rounded-lg px-2.5 py-2 text-[11.5px] leading-relaxed',
                    isRight
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'bg-amber-50 text-amber-950 border border-amber-200'
                  )}
                >
                  <strong>{isRight ? 'Correto!' : `Resposta certa: ${item.correctKey}.`}</strong>{' '}
                  {item.explanation}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function MemoryCalloutView({
  component,
  dataModel,
}: {
  component: Extract<A2UIComponent, { component: 'MemoryCallout' }>;
  dataModel: Record<string, unknown>;
}) {
  const memoryTip = resolveA2UIBinding<string>(component.memoryTip, dataModel, '');
  const practicalExample = resolveA2UIBinding<string>(component.practicalExample, dataModel, '');

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3.5 flex items-start gap-2.5">
        <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div>
          <div className="text-xs font-semibold text-amber-900 mb-0.5">Dica para memorizar</div>
          <p className="text-xs leading-relaxed text-amber-900/90">{memoryTip}</p>
        </div>
      </div>

      <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3.5 text-xs text-zinc-700 leading-relaxed">
        <strong className="text-zinc-900 block mb-0.5">Aplicação prática</strong>
        {practicalExample}
      </div>
    </div>
  );
}

function EvidenceCitationStripView({
  component,
  dataModel,
}: {
  component: Extract<A2UIComponent, { component: 'EvidenceCitationStrip' }>;
  dataModel: Record<string, unknown>;
}) {
  const sources = resolveA2UIBinding<A2UIEvidenceSourceItem[]>(component.sources, dataModel, []);
  if (sources.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-[11px] font-semibold text-zinc-500">Evidências A2UI:</span>
      {sources.map((src, i) => {
        const official =
          Boolean(src.isOfficial) ||
          src.retrievalScope === 'official_core' ||
          src.docType === 'syllabus';
        return (
          <span
            key={`${src.title}-${i}`}
            title={src.citation ?? src.title}
            className={cn(
              'text-[11px] px-2 py-0.5 rounded-full border inline-flex items-center gap-1',
              official
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-indigo-50 text-indigo-800 border-indigo-200'
            )}
          >
            <span className="font-semibold">{official ? 'OFICIAL' : 'ACADÊMICO'}</span>
            <span>• {src.title}</span>
            {src.locator && src.locator !== 'localizador indisponível' && (
              <span className="font-mono text-[10px] opacity-85">({src.locator})</span>
            )}
          </span>
        );
      })}
    </div>
  );
}

function ActionBarView({
  component,
  dataModel,
  onAction,
  actionPendingId,
  savedNoteConfirm,
}: {
  component: Extract<A2UIComponent, { component: 'ActionBar' }>;
  dataModel: Record<string, unknown>;
  onAction: (action: A2UIActionCall, actionId: string) => Promise<void> | void;
  actionPendingId?: string | null;
  savedNoteConfirm?: string | null;
}) {
  const notePreview = resolveA2UIBinding<A2UINotePreview>(component.notePreview, dataModel, {
    title: 'Nota de revisão',
    tags: [],
    wikilinks: [],
  });

  return (
    <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/35 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
            <Brain className="w-3.5 h-3.5 text-violet-600 shrink-0" />
            <span className="truncate">Nota pronta para o Segundo Cérebro: {notePreview.title}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {notePreview.tags.map((tag) => (
              <span
                key={tag}
                className="text-[10.5px] px-1.5 py-0.5 rounded bg-white border border-zinc-200 text-zinc-600 font-mono"
              >
                #{tag}
              </span>
            ))}
            {notePreview.wikilinks.map((wl) => (
              <span
                key={wl}
                className="text-[10.5px] px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-700 font-mono"
              >
                [[{wl}]]
              </span>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {component.actions.map((btn) => {
            const isBusy = actionPendingId === btn.id;
            const isSave = btn.action['@call'] === 'save_to_second_brain';
            return (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(actionPendingId)}
                onClick={() => void onAction(btn.action, btn.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50',
                  btn.variant === 'primary'
                    ? 'bg-violet-600 hover:bg-violet-700 text-white'
                    : 'bg-white hover:bg-zinc-50 text-zinc-700 border border-zinc-200'
                )}
              >
                {isSave ? (
                  <Brain className={cn('w-3.5 h-3.5', isBusy && 'animate-pulse')} />
                ) : (
                  <RefreshCw className={cn('w-3.5 h-3.5', isBusy && 'animate-spin')} />
                )}
                {isBusy ? 'Executando...' : btn.label}
              </button>
            );
          })}
        </div>
      </div>

      {savedNoteConfirm && (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{savedNoteConfirm}</span>
        </div>
      )}
    </div>
  );
}

export function A2UISurfaceRenderer({
  messages,
  diagnosis,
  onAction,
  actionPendingId,
  savedNoteConfirm,
}: A2UISurfaceRendererProps) {
  const [showProtocolJson, setShowProtocolJson] = useState(false);

  const surface = useMemo(() => applyA2UIMessages(messages), [messages]);

  if (surface.deleted || surface.components.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3.5">
      {/* Cabeçalho da superfície declarativa A2UI v1.0 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 border border-zinc-200/80 px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
            <Layers className="w-3 h-3" />
            A2UI v1.0
          </span>
          <span className="text-[11px] font-mono text-zinc-500">
            @catalogId: {surface.catalogId}
          </span>
        </div>
        {diagnosis && (
          <span className="text-[11px] font-medium text-indigo-800">{diagnosis}</span>
        )}
      </div>

      {/* Renderização declarativa dos componentes autorizados */}
      {surface.components.map((comp) => {
        switch (comp.component) {
          case 'ComparisonCard':
            return (
              <ComparisonCardView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
              />
            );
          case 'MiniQuizCard':
            return (
              <MiniQuizCardView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
              />
            );
          case 'DistractorMatrix':
            return (
              <DistractorMatrixView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
              />
            );
          case 'MemoryCallout':
            return (
              <MemoryCalloutView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
              />
            );
          case 'EvidenceCitationStrip':
            return (
              <EvidenceCitationStripView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
              />
            );
          case 'ActionBar':
            return (
              <ActionBarView
                key={comp.id}
                component={comp}
                dataModel={surface.dataModel}
                onAction={(act, actionId) => onAction(act, actionId)}
                actionPendingId={actionPendingId}
                savedNoteConfirm={savedNoteConfirm}
              />
            );
        }
      })}

      {/* Inspetor opcional do payload JSON do protocolo A2UI */}
      <div className="pt-1">
        <button
          type="button"
          onClick={() => setShowProtocolJson((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-500 hover:text-zinc-900"
        >
          <Code2 className="w-3.5 h-3.5 text-indigo-600" />
          Inspecionar protocolo A2UI v1.0 ({messages.length} mensagens)
          {showProtocolJson ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>

        {showProtocolJson && (
          <pre className="mt-2 max-h-72 overflow-auto rounded-xl bg-zinc-950 text-zinc-100 p-3 text-[11px] font-mono leading-relaxed">
            {JSON.stringify(messages, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
