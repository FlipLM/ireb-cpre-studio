'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  FileJson,
  FileText,
  GitBranch,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTrack } from '@/components/TrackContext';
import { cn } from '@/lib/utils';
import type {
  AgentGraphRunRecord,
  GeneratedQuestionDraft,
  GraphTraceStep,
  KnowledgeDocument,
  QuestionType,
  Topic,
} from '@/types/domain';

const GRAPH_ARCHITECTURE = [
  {
    name: 'track_ingestion_graph',
    title: 'Destrinchador de Base da Trilha',
    nodes: [
      'chunk_source_material',
      'extract_curriculum_and_topics',
      'decompose_atomic_notes',
      'persist_track_brain',
    ],
    concept: 'Ingestão Knowledge-First (PDF/MD/TXT) → Tópicos + Notas Obsidian + _MOC',
  },
  {
    name: 'rag_optimizer_graph',
    title: 'Agente Especialista Auto-RAG & BI',
    nodes: [
      'index_and_prepare_corpus',
      'build_golden_dataset',
      'run_strategy_benchmark',
      'select_winner_and_apply',
      'compose_bi_report',
    ],
    concept:
      'Benchmark automático de 5 estratégias RAG (pgvector + FTS + HyDE + Wikilinks) com LLM-as-a-Judge e relatório BI',
  },
  {
    name: 'tutor_graph',
    title: 'Tutor RAG + Auto-Auditoria',
    nodes: ['diagnose_question', 'retrieve_second_brain', 'draft_explanation', 'audit_fidelity (loop)'],
    concept: 'StateGraph + Structured Output (Zod) + Reflection condicional',
  },
  {
    name: 'professor_graph',
    title: 'Mentor Socrático Anti-Vazamento',
    nodes: ['classify_intent', 'retrieve_second_brain', 'compose_reply', 'anti_leak_guard (loop)'],
    concept: 'StateGraph + MemorySaver checkpointer + Guardrail condicional',
  },
  {
    name: 'question_generator_graph',
    title: 'Gerador & Revisor de Questões',
    nodes: ['load_context', 'extract_blueprint', 'generate_questions', 'review_questions (loop)'],
    concept: 'Pipeline multi-etapa RAG → Blueprint → Zod Batch → Reflection',
  },
  {
    name: 'obsidian_distiller_graph',
    title: 'Destilador Segundo Cérebro',
    nodes: ['discover_wikilinks', 'synthesize_note', 'persist_and_sync'],
    concept: 'Zettelkasten automatizado com descoberta de [[wikilinks]] e sync Obsidian',
  },
];

export default function GeradorPage() {
  const { tracks, activeTrackId, refreshTracks } = useTrack();
  const [tab, setTab] = useState<'ai' | 'manual' | 'inspector'>('ai');

  const [targetTrackId, setTargetTrackId] = useState<string>('ireb-cpre-fl');
  const [topics, setTopics] = useState<Topic[]>([]);
  const [docs, setDocs] = useState<KnowledgeDocument[]>([]);
  const [loadingResources, setLoadingResources] = useState(true);

  // Gate de Base de Conhecimento (quando a trilha ainda não tem notas destrinchadas)
  const [gateFiles, setGateFiles] = useState<File[]>([]);
  const [gateText, setGateText] = useState('');
  const [gateIngesting, setGateIngesting] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateTrace, setGateTrace] = useState<GraphTraceStep[]>([]);

  // Aba 1: Gerador LangGraph
  const [selectedTopicId, setSelectedTopicId] = useState<string>('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [sourceContent, setSourceContent] = useState('');
  const [count, setCount] = useState(3);
  const [questionStyle, setQuestionStyle] = useState<'unica' | 'multipla' | 'mista'>('unica');
  const [difficulty, setDifficulty] = useState<'basico' | 'intermediario' | 'avancado'>('intermediario');
  const [generating, setGenerating] = useState(false);
  const [drafts, setDrafts] = useState<GeneratedQuestionDraft[]>([]);
  const [genTrace, setGenTrace] = useState<GraphTraceStep[]>([]);
  const [blueprint, setBlueprint] = useState('');
  const [genProvider, setGenProvider] = useState('');
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [genMsg, setGenMsg] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);

  // Aba 2: Manual + JSON
  const [manualEnunciado, setManualEnunciado] = useState('');
  const [manualTipo, setManualTipo] = useState<QuestionType>('unica');
  const [altA, setAltA] = useState('');
  const [altB, setAltB] = useState('');
  const [altC, setAltC] = useState('');
  const [altD, setAltD] = useState('');
  const [manualCorrect, setManualCorrect] = useState('A');
  const [manualExplicacao, setManualExplicacao] = useState('');
  const [manualSaving, setManualSaving] = useState(false);
  const [manualMsg, setManualMsg] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState('');

  // Aba 3: LangGraph Inspector
  const [runs, setRuns] = useState<AgentGraphRunRecord[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);

  useEffect(() => {
    if (activeTrackId && activeTrackId !== 'all') {
      setTargetTrackId(activeTrackId);
    } else if (tracks[0]) {
      setTargetTrackId(tracks[0].id);
    }
  }, [activeTrackId, tracks]);

  const loadTrackResources = useCallback(async (trackId: string) => {
    setLoadingResources(true);
    try {
      const [trackRes, docsRes] = await Promise.all([
        fetch(`/api/tracks/${encodeURIComponent(trackId)}`),
        fetch(`/api/brain/documents?trackId=${encodeURIComponent(trackId)}`),
      ]);
      if (trackRes.ok) {
        const td = (await trackRes.json()) as { topics?: Topic[] };
        setTopics(td.topics ?? []);
        setSelectedTopicId(td.topics?.[0]?.id ?? '');
      }
      if (docsRes.ok) {
        const dd = (await docsRes.json()) as { documents?: KnowledgeDocument[] };
        setDocs(dd.documents ?? []);
      }
    } catch {
      // ignora
    } finally {
      setLoadingResources(false);
    }
  }, []);

  const selectedTrack = tracks.find((t) => t.id === targetTrackId);
  const hasKnowledgeBase =
    targetTrackId === 'ireb-cpre-fl' ||
    docs.some((d) => d.docType !== 'moc') ||
    Boolean(selectedTrack?.stats?.hasKnowledgeBase);

  const handleGateIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (gateFiles.length === 0 && gateText.trim().length < 60) {
      setGateError('Anexe um arquivo (.pdf, .md, .txt) ou cole pelo menos 60 caracteres de conteúdo.');
      return;
    }
    setGateIngesting(true);
    setGateError(null);
    setGateTrace([]);
    try {
      const fd = new FormData();
      if (gateText.trim()) fd.append('rawText', gateText.trim());
      for (const f of gateFiles) {
        fd.append('files', f);
      }

      const res = await fetch(`/api/tracks/${encodeURIComponent(targetTrackId)}/ingest`, {
        method: 'POST',
        body: fd,
      });
      const data = (await res.json()) as {
        result?: { trace: GraphTraceStep[]; notesCreated: number };
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Erro ao destrinchar base de conteúdo.');
      }

      setGateTrace(data.result.trace);
      setGateFiles([]);
      setGateText('');
      await Promise.all([loadTrackResources(targetTrackId), refreshTracks()]);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Erro ao destrinchar base.');
    } finally {
      setGateIngesting(false);
    }
  };

  useEffect(() => {
    if (targetTrackId) {
      void loadTrackResources(targetTrackId);
    }
  }, [targetTrackId, loadTrackResources]);

  const loadGraphRuns = useCallback(async () => {
    setLoadingRuns(true);
    try {
      const res = await fetch('/api/ai/graph-runs?limit=40');
      if (res.ok) {
        const d = (await res.json()) as { runs?: AgentGraphRunRecord[] };
        setRuns(d.runs ?? []);
      }
    } finally {
      setLoadingRuns(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'inspector') {
      void loadGraphRuns();
    }
  }, [tab, loadGraphRuns]);

  const toggleDocSelection = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleGenerateQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setGenError(null);
    setGenMsg(null);
    try {
      const topicName = topics.find((t) => t.id === selectedTopicId)?.name;
      const res = await fetch('/api/ai/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: targetTrackId,
          topicId: selectedTopicId || null,
          topicName,
          sourceContent,
          documentIds: selectedDocIds,
          count,
          questionStyle,
          difficulty,
        }),
      });
      const data = (await res.json()) as {
        result?: {
          drafts: GeneratedQuestionDraft[];
          blueprint: string;
          providerUsed: string;
          trace: GraphTraceStep[];
        };
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Erro ao gerar questões.');
      }
      setDrafts(data.result.drafts);
      setBlueprint(data.result.blueprint);
      setGenProvider(data.result.providerUsed);
      setGenTrace(data.result.trace);
      if (data.result.drafts.length === 0) {
        setGenError('Nenhuma questão foi gerada. Verifique suas chaves de IA ou amplie o conteúdo-fonte.');
      }
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro no gerador.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveAllDrafts = async () => {
    if (drafts.length === 0) return;
    setSavingDrafts(true);
    setGenError(null);
    try {
      const res = await fetch(`/api/tracks/${encodeURIComponent(targetTrackId)}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: drafts.map((d) => ({
            ...d,
            topicId: selectedTopicId || d.topicId || null,
            sourceOrigin: 'ai_generated',
          })),
        }),
      });
      const data = (await res.json()) as { count?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar questões.');
      setGenMsg(`${data.count ?? drafts.length} questão(ões) salva(s) na trilha! Já estão disponíveis em Estudar e Simulados.`);
      setDrafts([]);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSavingDrafts(false);
    }
  };

  const handleSaveManualQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualSaving(true);
    setManualMsg(null);
    try {
      const respostaCorreta =
        manualTipo === 'multipla'
          ? manualCorrect
              .split(',')
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : manualCorrect.trim().toUpperCase();

      const res = await fetch(`/api/tracks/${encodeURIComponent(targetTrackId)}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questions: [
            {
              enunciado: manualEnunciado,
              tipo: manualTipo,
              alternativas: { A: altA, B: altB, C: altC, D: altD },
              respostaCorreta,
              explicacao: manualExplicacao,
              topicId: selectedTopicId || null,
              sourceOrigin: 'manual',
            },
          ],
        }),
      });
      const data = (await res.json()) as { count?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Erro ao salvar questão manual.');
      setManualMsg('Questão salva com sucesso na trilha!');
      setManualEnunciado('');
      setAltA('');
      setAltB('');
      setAltC('');
      setAltD('');
      setManualExplicacao('');
    } catch (err) {
      setManualMsg(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setManualSaving(false);
    }
  };

  const handleImportJsonBatch = async () => {
    setManualSaving(true);
    setManualMsg(null);
    try {
      const parsed = JSON.parse(jsonText) as Array<Record<string, unknown>>;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        throw new Error('Cole um array JSON válido de questões.');
      }
      const mapped = parsed.map((q) => ({
        codigo: typeof q.codigo === 'string' ? q.codigo : undefined,
        enunciado: String(q.enunciado ?? ''),
        tipo: (q.tipo === 'multipla' ? 'multipla' : 'unica') as QuestionType,
        alternativas: (q.alternativas as Record<string, string>) ?? {},
        respostaCorreta: (q.resposta_correta ?? q.respostaCorreta ?? 'A') as string | string[],
        explicacao: String(q.explicacao ?? ''),
        topicId: selectedTopicId || null,
        sourceOrigin: 'import_json' as const,
      }));
      const res = await fetch(`/api/tracks/${encodeURIComponent(targetTrackId)}/questions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: mapped }),
      });
      const data = (await res.json()) as { count?: number; error?: string };
      if (!res.ok) throw new Error(data.error || 'Erro na importação.');
      setManualMsg(`${data.count ?? mapped.length} questão(ões) importada(s) para a trilha!`);
      setJsonText('');
    } catch (err) {
      setManualMsg(err instanceof Error ? err.message : 'Erro ao importar JSON.');
    } finally {
      setManualSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            LangChain.js + LangGraph.js Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            Estúdio de Questões & LangGraph Lab
          </h1>
          <p className="text-sm text-zinc-600 mt-1">
            Gere questões inéditas a partir do seu Segundo Cérebro, cadastre questões manualmente e
            inspecione os traces dos grafos LangGraph.
          </p>
        </div>

        <div className="w-full sm:w-64">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
            Trilha de destino
          </label>
          <select
            value={targetTrackId}
            onChange={(e) => setTargetTrackId(e.target.value)}
            className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900"
          >
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Abas */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        <button
          type="button"
          onClick={() => setTab('ai')}
          className={cn(
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors',
            tab === 'ai' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50'
          )}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Gerador LangGraph
        </button>
        <button
          type="button"
          onClick={() => setTab('manual')}
          className={cn(
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors',
            tab === 'manual' ? 'bg-zinc-900 text-white' : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50'
          )}
        >
          <Plus className="w-3.5 h-3.5" />
          Cadastro Manual / JSON
        </button>
        <button
          type="button"
          onClick={() => setTab('inspector')}
          className={cn(
            'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors',
            tab === 'inspector' ? 'bg-indigo-600 text-white' : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50'
          )}
        >
          <GitBranch className="w-3.5 h-3.5" />
          LangGraph Inspector
        </button>
      </div>

      {/* ABA 1: GERADOR LANGGRAPH */}
      {tab === 'ai' && !loadingResources && !hasKnowledgeBase && (
        <div className="bg-white rounded-2xl border border-amber-200 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0 text-amber-700">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-zinc-950">
                Geração de Questões bloqueada até existir uma Base no Segundo Cérebro
              </h2>
              <p className="text-xs sm:text-sm text-zinc-600 mt-1">
                A trilha <strong>{selectedTrack?.title ?? targetTrackId}</strong> ainda não possui
                conteúdo destrinchado. Envie abaixo um PDF, Markdown, TXT ou cole o material de estudo
                para o grafo <code>track_ingestion_graph</code> estruturar os tópicos e notas no
                Obsidian primeiro.
              </p>
            </div>
          </div>

          <form onSubmit={handleGateIngest} className="space-y-3">
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-zinc-300 hover:border-indigo-400 bg-zinc-50/70 p-5 cursor-pointer transition-colors">
              <Upload className="w-5 h-5 text-indigo-600" />
              <span className="text-xs font-semibold text-zinc-800">
                Anexar arquivos de estudo (.pdf, .md, .txt)
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.md,.txt,.markdown"
                onChange={(e) => {
                  const list = Array.from(e.target.files ?? []);
                  if (list.length > 0) setGateFiles((prev) => [...prev, ...list]);
                }}
                className="hidden"
              />
            </label>

            {gateFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {gateFiles.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-medium text-indigo-900"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {f.name}
                    <button
                      type="button"
                      onClick={() => setGateFiles((prev) => prev.filter((_, idx) => idx !== i))}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <textarea
              rows={6}
              value={gateText}
              onChange={(e) => setGateText(e.target.value)}
              placeholder="Ou cole aqui o conteúdo base (edital, syllabus, capítulos, documentação técnica)..."
              className="w-full rounded-xl border border-zinc-300 p-3 text-sm"
            />

            {gateError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {gateError}
              </p>
            )}

            {gateTrace.length > 0 && (
              <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 space-y-1">
                {gateTrace.map((s, idx) => (
                  <div key={idx} className="text-xs flex justify-between gap-2 text-zinc-600">
                    <span>
                      <strong className="font-mono text-indigo-700">{s.node}</strong> — {s.summary}
                    </span>
                    <span className="font-mono text-zinc-400">{s.durationMs}ms</span>
                  </div>
                ))}
              </div>
            )}

            <button
              type="submit"
              disabled={gateIngesting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <Sparkles className={cn('w-4 h-4', gateIngesting && 'animate-spin')} />
              {gateIngesting
                ? 'Destrinchando base no Obsidian...'
                : 'Destrinchar Base com LangGraph e Desbloquear Questões'}
            </button>
          </form>
        </div>
      )}

      {tab === 'ai' && (loadingResources || hasKnowledgeBase) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleGenerateQuestions}
            className="lg:col-span-5 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-4 h-fit"
          >
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Tópico / Assunto</label>
              <select
                value={selectedTopicId}
                onChange={(e) => setSelectedTopicId(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm bg-white"
              >
                <option value="">Geral da trilha</option>
                {topics.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.name}
                  </option>
                ))}
              </select>
            </div>

            {docs.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-semibold text-zinc-700">
                    Usar notas do Segundo Cérebro ({selectedDocIds.length}/{docs.length})
                  </label>
                  <div className="flex items-center gap-2 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setSelectedDocIds(docs.map((d) => d.id))}
                      className="text-indigo-600 hover:text-indigo-800"
                    >
                      Selecionar todas
                    </button>
                    {selectedDocIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDocIds([])}
                        className="text-zinc-500 hover:text-zinc-800"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 border border-zinc-200 rounded-xl p-2 bg-zinc-50">
                  {docs.map((d) => (
                    <label
                      key={d.id}
                      className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer hover:bg-white p-1 rounded"
                    >
                      <input
                        type="checkbox"
                        checked={selectedDocIds.includes(d.id)}
                        onChange={() => toggleDocSelection(d.id)}
                      />
                      <span className="truncate font-medium">{d.title}</span>
                      <span className="text-[10px] text-zinc-400 ml-auto">{d.docType}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Conteúdo base extra (cole artigo, resumo, lei ou documentação)
              </label>
              <textarea
                rows={5}
                value={sourceContent}
                onChange={(e) => setSourceContent(e.target.value)}
                placeholder="Opcional se você já selecionou notas do Segundo Cérebro..."
                className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Qtd</label>
                <select
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-300 px-2.5 py-2 text-xs bg-white"
                >
                  {[1, 3, 5, 10, 15, 20, 30, 40, 50].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'questão' : 'questões'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Tipo</label>
                <select
                  value={questionStyle}
                  onChange={(e) => setQuestionStyle(e.target.value as 'unica' | 'multipla' | 'mista')}
                  className="w-full rounded-xl border border-zinc-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="unica">Única</option>
                  <option value="multipla">Múltipla</option>
                  <option value="mista">Mista</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">Nível</label>
                <select
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as 'basico' | 'intermediario' | 'avancado')
                  }
                  className="w-full rounded-xl border border-zinc-300 px-2.5 py-2 text-xs bg-white"
                >
                  <option value="basico">Básico</option>
                  <option value="intermediario">Médio</option>
                  <option value="avancado">Avançado</option>
                </select>
              </div>
            </div>

            {count > 10 && (
              <p className="text-[11px] text-indigo-700 bg-indigo-50/70 border border-indigo-200/80 rounded-lg px-2.5 py-1.5">
                Lote grande ({count} questões): o LangGraph dividirá automaticamente em sub-lotes para
                manter a qualidade e evitar repetição.
              </p>
            )}

            <button
              type="submit"
              disabled={generating}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <Sparkles className={cn('w-4 h-4', generating && 'animate-spin')} />
              {generating ? 'Executando Grafo LangGraph...' : 'Gerar Questões com LangGraph'}
            </button>

            {genError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {genError}
              </p>
            )}
            {genMsg && (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                {genMsg}
              </p>
            )}
          </form>

          {/* Rascunhos + Trace */}
          <div className="lg:col-span-7 space-y-4">
            {genTrace.length > 0 && (
              <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-indigo-900">
                  <span className="flex items-center gap-1.5">
                    <GitBranch className="w-4 h-4 text-indigo-600" />
                    Execução: question_generator_graph
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500">{genProvider}</span>
                </div>
                {blueprint && (
                  <p className="text-xs text-zinc-600 bg-zinc-50 rounded-lg p-2.5 border border-zinc-200/70">
                    <strong>Matriz extraída:</strong> {blueprint}
                  </p>
                )}
                <div className="space-y-1">
                  {genTrace.map((s, i) => (
                    <div key={i} className="text-xs flex justify-between gap-2">
                      <span>
                        <strong className="font-mono text-indigo-700">{s.node}</strong> — {s.summary}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400">{s.durationMs}ms</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {drafts.length > 0 ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-zinc-900">
                    Rascunhos Gerados ({drafts.length})
                  </h2>
                  <button
                    type="button"
                    disabled={savingDrafts}
                    onClick={handleSaveAllDrafts}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <Check className="w-4 h-4" />
                    {savingDrafts ? 'Salvando...' : 'Aprovar e Salvar Todas na Trilha'}
                  </button>
                </div>

                {drafts.map((d, idx) => (
                  <div
                    key={idx}
                    className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">
                        Questão #{idx + 1} • {d.tipo === 'multipla' ? 'Múltipla' : 'Única'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-sm font-medium text-zinc-900">{d.enunciado}</p>
                    <div className="space-y-1 text-xs text-zinc-700">
                      {Object.entries(d.alternativas).map(([k, v]) => {
                        const correctList = Array.isArray(d.respostaCorreta)
                          ? d.respostaCorreta
                          : [d.respostaCorreta];
                        const isRight = correctList.includes(k);
                        return (
                          <div
                            key={k}
                            className={cn(
                              'px-2.5 py-1.5 rounded-lg border',
                              isRight
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                                : 'bg-zinc-50 border-zinc-100'
                            )}
                          >
                            {k}) {v}
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-xs text-zinc-600 bg-zinc-50 rounded-lg p-2.5">
                      <strong>Explicação:</strong> {d.explicacao}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500">
                Selecione notas do Segundo Cérebro ou cole um conteúdo ao lado e clique em{' '}
                <strong>Gerar Questões com LangGraph</strong>.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: MANUAL / JSON */}
      {tab === 'manual' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveManualQuestion}
            className="bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-zinc-900">Cadastrar Questão Manualmente</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Tópico</label>
                <select
                  value={selectedTopicId}
                  onChange={(e) => setSelectedTopicId(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="">Geral</option>
                  {topics.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">Tipo</label>
                <select
                  value={manualTipo}
                  onChange={(e) => setManualTipo(e.target.value as QuestionType)}
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs bg-white"
                >
                  <option value="unica">Resposta Única</option>
                  <option value="multipla">Múltipla Escolha</option>
                </select>
              </div>
            </div>

            <textarea
              required
              rows={3}
              value={manualEnunciado}
              onChange={(e) => setManualEnunciado(e.target.value)}
              placeholder="Enunciado da questão..."
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-1 gap-2">
              <input required value={altA} onChange={(e) => setAltA(e.target.value)} placeholder="Alternativa A" className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs" />
              <input required value={altB} onChange={(e) => setAltB(e.target.value)} placeholder="Alternativa B" className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs" />
              <input required value={altC} onChange={(e) => setAltC(e.target.value)} placeholder="Alternativa C" className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs" />
              <input required value={altD} onChange={(e) => setAltD(e.target.value)} placeholder="Alternativa D" className="rounded-xl border border-zinc-300 px-3 py-1.5 text-xs" />
            </div>
            <input
              required
              value={manualCorrect}
              onChange={(e) => setManualCorrect(e.target.value)}
              placeholder={manualTipo === 'multipla' ? 'Gabarito (ex.: A,C)' : 'Gabarito (ex.: B)'}
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs font-mono"
            />
            <textarea
              rows={2}
              value={manualExplicacao}
              onChange={(e) => setManualExplicacao(e.target.value)}
              placeholder="Explicação / fundamentação oficial..."
              className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={manualSaving}
              className="w-full py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold"
            >
              {manualSaving ? 'Salvando...' : 'Salvar Questão na Trilha'}
            </button>
            {manualMsg && (
              <p className="text-xs text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-2">
                {manualMsg}
              </p>
            )}
          </form>

          <div className="bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileJson className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-zinc-900">
                  Importar Lote JSON na Trilha (até 500 questões)
                </h2>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 text-indigo-700 text-xs font-semibold cursor-pointer hover:bg-indigo-100">
                <Upload className="w-3.5 h-3.5" />
                Carregar arquivo .json
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setJsonText(await f.text());
                  }}
                />
              </label>
            </div>
            <p className="text-xs text-zinc-500">
              Cole ou carregue um arquivo JSON com até 500 questões contendo <code>enunciado</code>,{' '}
              <code>tipo</code>, <code>alternativas</code>, <code>resposta_correta</code> e{' '}
              <code>explicacao</code>.
            </p>
            <textarea
              rows={13}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              placeholder={`[\n  {\n    "enunciado": "Qual cláusula...",\n    "tipo": "unica",\n    "alternativas": {"A": "...", "B": "...", "C": "...", "D": "..."},\n    "resposta_correta": "B",\n    "explicacao": "..."\n  }\n]`}
              className="w-full rounded-xl border border-zinc-300 p-3 text-xs font-mono"
            />
            <button
              type="button"
              disabled={manualSaving || !jsonText.trim()}
              onClick={handleImportJsonBatch}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              Importar Array JSON
            </button>
          </div>
        </div>
      )}

      {/* ABA 3: LANGGRAPH INSPECTOR */}
      {tab === 'inspector' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {GRAPH_ARCHITECTURE.map((g) => (
              <div key={g.name} className="bg-white rounded-2xl border border-zinc-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                    {g.name}
                  </span>
                  <span className="text-[11px] text-zinc-500">@langchain/langgraph</span>
                </div>
                <div className="text-sm font-bold text-zinc-900">{g.title}</div>
                <p className="text-xs text-zinc-600">{g.concept}</p>
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  {g.nodes.map((node, i) => (
                    <span key={node} className="inline-flex items-center gap-1 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 border border-zinc-200">
                        {node}
                      </span>
                      {i < g.nodes.length - 1 && <span className="text-zinc-400">→</span>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-zinc-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-zinc-900">
                  Histórico de Execuções Reais (`agent_graph_runs`)
                </h2>
              </div>
              <button
                type="button"
                onClick={loadGraphRuns}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium hover:bg-zinc-50"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', loadingRuns && 'animate-spin')} />
                Atualizar
              </button>
            </div>

            {runs.length === 0 ? (
              <p className="text-xs text-zinc-500 py-6 text-center">
                Nenhuma execução registrada ainda. Use o Tutor, Mentor IA, Destilador Obsidian ou Gerador de Questões para ver os traces aqui.
              </p>
            ) : (
              <div className="space-y-3">
                {runs.map((run) => (
                  <div key={run.id} className="rounded-xl border border-zinc-200 p-3.5 space-y-2 bg-zinc-50/50">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700">
                          {run.graphName}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-zinc-200/70 text-zinc-700">
                          {run.providerUsed ?? 'local'}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-zinc-500">
                        {run.durationMs}ms • {new Date(run.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-800 font-medium">{run.inputSummary}</p>
                    <div className="space-y-1 pl-2 border-l-2 border-indigo-200">
                      {run.traceSteps.map((s, idx) => (
                        <div key={idx} className="text-[11.5px] flex justify-between gap-2 text-zinc-600">
                          <span>
                            <strong className="font-mono text-zinc-900">{s.node}</strong> ({s.status}): {s.summary}
                          </span>
                          <span className="font-mono text-zinc-400 shrink-0">{s.durationMs}ms</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
