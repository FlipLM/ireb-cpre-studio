'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Database,
  Download,
  Gauge,
  GitBranch,
  Lightbulb,
  RefreshCw,
  Sparkles,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTrack } from '@/components/TrackContext';
import { cn } from '@/lib/utils';
import type {
  GraphTraceStep,
  RagCandidateMetric,
  RagConfig,
  RagEvalRunRecord,
  RagStrategy,
} from '@/types/domain';

const SHORT_LABEL_BY_STRATEGY: Record<RagStrategy, string> = {
  lexical_fts: 'Lexical (FTS)',
  semantic_vector: 'Semântica (Vetor)',
  hybrid_rrf: 'Híbrida (RRF)',
  hyde_hybrid: 'HyDE + Híbrida',
  hybrid_wikilink_graph: 'Híbrida + Grafo',
  hybrid_rerank_pro: 'Híbrida Pro + Reranker',
};

export default function RagLabBiPage() {
  const { tracks, activeTrackId, activeTrack, refreshTracks } = useTrack();
  const [targetTrackId, setTargetTrackId] = useState<string>('ireb-cpre-fl');
  const [sampleSize, setSampleSize] = useState<5 | 8>(5);

  const [activeRagConfig, setActiveRagConfig] = useState<RagConfig | null>(null);
  const [chunksIndexed, setChunksIndexed] = useState<number>(0);
  const [runs, setRuns] = useState<RagEvalRunRecord[]>([]);
  const [selectedRun, setSelectedRun] = useState<RagEvalRunRecord | null>(null);
  const [trace, setTrace] = useState<GraphTraceStep[]>([]);

  const [loading, setLoading] = useState(true);
  const [optimizing, setOptimizing] = useState(false);
  const [applyingStrategy, setApplyingStrategy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expandedAudit, setExpandedAudit] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (activeTrackId && activeTrackId !== 'all') {
      setTargetTrackId(activeTrackId);
    } else if (tracks[0]) {
      setTargetTrackId(tracks[0].id);
    }
  }, [activeTrackId, tracks]);

  const loadBiData = useCallback(async (trackId: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ai/rag-optimize?trackId=${encodeURIComponent(trackId)}`);
      if (!res.ok) throw new Error('Falha ao carregar métricas do RAG BI.');
      const data = (await res.json()) as {
        activeRagConfig?: RagConfig;
        chunksIndexed?: number;
        runs?: RagEvalRunRecord[];
      };
      setActiveRagConfig(data.activeRagConfig ?? null);
      setChunksIndexed(data.chunksIndexed ?? 0);
      const list = data.runs ?? [];
      setRuns(list);
      setSelectedRun((prev) => {
        if (prev && list.some((r) => r.id === prev.id)) {
          return list.find((r) => r.id === prev.id) ?? list[0] ?? null;
        }
        return list[0] ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (targetTrackId) {
      void loadBiData(targetTrackId);
    }
  }, [targetTrackId, loadBiData]);

  const handleRunOptimizer = async () => {
    setOptimizing(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/rag-optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: targetTrackId,
          sampleSize,
          autoApply: true,
        }),
      });
      const data = (await res.json()) as {
        run?: RagEvalRunRecord;
        activeRagConfig?: RagConfig;
        trace?: GraphTraceStep[];
        error?: string;
      };
      if (!res.ok || !data.run) {
        throw new Error(data.error || 'Erro ao executar Agente Especialista Auto-RAG.');
      }
      setSelectedRun(data.run);
      setRuns((prev) => [data.run!, ...prev]);
      if (data.activeRagConfig) setActiveRagConfig(data.activeRagConfig);
      if (data.trace) setTrace(data.trace);
      await Promise.all([loadBiData(targetTrackId), refreshTracks()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao otimizar RAG.');
    } finally {
      setOptimizing(false);
    }
  };

  const handleApplyCandidate = async (m: RagCandidateMetric) => {
    setApplyingStrategy(m.strategy);
    try {
      const res = await fetch('/api/ai/rag-optimize', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: targetTrackId,
          config: {
            strategy: m.strategy,
            topK: m.topK,
            chunkSize: activeRagConfig?.chunkSize ?? 1000,
            chunkOverlap: activeRagConfig?.chunkOverlap ?? 150,
            winnerScore: m.compositeScore,
          },
        }),
      });
      if (res.ok) {
        const d = (await res.json()) as { activeRagConfig: RagConfig };
        setActiveRagConfig(d.activeRagConfig);
        await refreshTracks();
      }
    } finally {
      setApplyingStrategy(null);
    }
  };

  const handleExportPowerBiCsv = () => {
    if (!selectedRun) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [
      [
        'tipo_registro',
        'run_id',
        'track_id',
        'estrategia',
        'label',
        'topk',
        'score_bi',
        'hit_rate_percent',
        'mrr',
        'cobertura_termos_0_10',
        'relevancia_0_10',
        'fidelidade_0_10',
        'latencia_ms',
        'questao_codigo',
        'topico',
        'baseline_hit',
        'campea_hit',
        'notas',
      ].join(';'),
    ];

    for (const m of selectedRun.candidatesMetrics) {
      rows.push(
        [
          'estrategia',
          selectedRun.id,
          selectedRun.trackId,
          m.strategy,
          m.label,
          m.topK,
          m.compositeScore,
          m.hitRatePercent,
          m.mrr,
          m.termCoverageScore,
          m.contextRelevanceScore,
          m.faithfulnessScore,
          m.avgLatencyMs,
          '',
          '',
          '',
          '',
          m.judgeNotes,
        ]
          .map(esc)
          .join(';')
      );
    }

    for (const q of selectedRun.perQuestionAudit) {
      rows.push(
        [
          'auditoria_questao',
          selectedRun.id,
          selectedRun.trackId,
          selectedRun.winnerStrategy,
          '',
          selectedRun.winnerConfig.topK,
          selectedRun.winnerScore,
          '',
          '',
          '',
          '',
          '',
          '',
          q.codigo,
          q.topicName,
          q.baselineHit ? '1' : '0',
          q.winnerHit ? '1' : '0',
          q.question,
        ]
          .map(esc)
          .join(';')
      );
    }

    const blob = new Blob([`\uFEFF${rows.join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rag-bi-${selectedRun.trackId}-${selectedRun.id.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const winnerMetric = useMemo(() => {
    if (!selectedRun) return null;
    return (
      selectedRun.candidatesMetrics.find((c) => c.strategy === selectedRun.winnerStrategy) ??
      selectedRun.candidatesMetrics[0] ??
      null
    );
  }, [selectedRun]);

  const baselineMetric = useMemo(() => {
    if (!selectedRun) return null;
    return (
      selectedRun.candidatesMetrics.find((c) => c.strategy === 'lexical_fts') ??
      selectedRun.candidatesMetrics[selectedRun.candidatesMetrics.length - 1] ??
      null
    );
  }, [selectedRun]);

  const barChartData = useMemo(() => {
    if (!selectedRun) return [];
    return selectedRun.candidatesMetrics.map((m) => ({
      name: SHORT_LABEL_BY_STRATEGY[m.strategy] ?? m.strategy,
      'Score BI': m.compositeScore,
      'Hit@K (%)': m.hitRatePercent,
      'Relevância (0-100)': Number((m.contextRelevanceScore * 10).toFixed(1)),
      'Latência (ms)': m.avgLatencyMs,
    }));
  }, [selectedRun]);

  const radarData = useMemo(() => {
    if (!winnerMetric || !baselineMetric) return [];
    return [
      {
        axis: 'Hit@K',
        Campea: winnerMetric.hitRatePercent,
        Baseline: baselineMetric.hitRatePercent,
      },
      {
        axis: 'Ranking (MRR)',
        Campea: Number((winnerMetric.mrr * 100).toFixed(1)),
        Baseline: Number((baselineMetric.mrr * 100).toFixed(1)),
      },
      {
        axis: 'Relevância',
        Campea: Number((winnerMetric.contextRelevanceScore * 10).toFixed(1)),
        Baseline: Number((baselineMetric.contextRelevanceScore * 10).toFixed(1)),
      },
      {
        axis: 'Fidelidade',
        Campea: Number((winnerMetric.faithfulnessScore * 10).toFixed(1)),
        Baseline: Number((baselineMetric.faithfulnessScore * 10).toFixed(1)),
      },
      {
        axis: 'Velocidade',
        Campea: winnerMetric.speedScore,
        Baseline: baselineMetric.speedScore,
      },
    ];
  }, [winnerMetric, baselineMetric]);

  const activeTrackTitle =
    tracks.find((t) => t.id === targetTrackId)?.title ?? activeTrack?.title ?? targetTrackId;

  return (
    <div className="space-y-6">
      {/* HEADER EXECUTIVO BI */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold mb-2">
            <Gauge className="w-3.5 h-3.5" />
            Agente Especialista Auto-RAG &amp; BI Analytics
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            RAG BI &amp; Otimizador Automático
          </h1>
          <p className="text-sm text-zinc-600 mt-1 max-w-2xl">
            Sem precisar configurar nada: o agente testa 6 estratégias de recuperação no seu conteúdo,
            julga a qualidade com <strong>LLM-as-a-Judge</strong>, aplica a melhor na trilha e gera
            este relatório executivo comparativo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Trilha analisada"
            value={targetTrackId}
            onChange={(e) => setTargetTrackId(e.target.value)}
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900"
          >
            {tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Tamanho da bateria"
            value={sampleSize}
            onChange={(e) => setSampleSize(Number(e.target.value) as 5 | 8)}
            className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900"
          >
            <option value={5}>Teste Rápido (5 perguntas)</option>
            <option value={8}>Teste Profundo (8 perguntas)</option>
          </select>

          <button
            type="button"
            disabled={optimizing}
            onClick={handleRunOptimizer}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold shadow-xs disabled:opacity-50 transition-colors"
          >
            <Sparkles className={cn('w-4 h-4', optimizing && 'animate-spin')} />
            {optimizing
              ? 'Testando 6 estratégias...'
              : 'Otimizar RAG Automaticamente'}
          </button>

          {selectedRun && (
            <button
              type="button"
              onClick={handleExportPowerBiCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 transition-colors"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              Exportar BI (.csv)
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* 4 KPI CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Estratégia Ativa ({activeTrackTitle})</span>
            <Cpu className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-lg font-bold text-zinc-950">
            {activeRagConfig ? SHORT_LABEL_BY_STRATEGY[activeRagConfig.strategy] : 'Híbrida (RRF)'}
          </div>
          <div className="text-[11px] text-zinc-500">
            Top-K={activeRagConfig?.topK ?? 5} • Chunk={activeRagConfig?.chunkSize ?? 1000}/
            {activeRagConfig?.chunkOverlap ?? 150}
            {activeRagConfig?.autoSelected && (
              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">
                Auto
              </span>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Ganho vs. Baseline Simples</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600">
            {selectedRun
              ? `${selectedRun.gainPercent >= 0 ? '+' : ''}${selectedRun.gainPercent}%`
              : '—'}
          </div>
          <div className="text-[11px] text-zinc-500">
            {selectedRun
              ? `${selectedRun.baselineScore} → ${selectedRun.winnerScore} pts`
              : 'Execute a 1ª auditoria acima'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Score Composto &amp; Hit@K</span>
            <Award className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-zinc-950">
            {winnerMetric ? `${winnerMetric.compositeScore}/100` : '—'}
          </div>
          <div className="text-[11px] text-zinc-500">
            {winnerMetric
              ? `Hit@K: ${winnerMetric.hitRatePercent}% • MRR: ${winnerMetric.mrr}`
              : 'Aguardando benchmark'}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Latência &amp; Chunks Indexados</span>
            <Database className="w-4 h-4 text-violet-600" />
          </div>
          <div className="text-2xl font-bold text-zinc-950">
            {winnerMetric ? `${winnerMetric.avgLatencyMs}ms` : '—'}
          </div>
          <div className="text-[11px] text-zinc-500">
            {chunksIndexed} chunks granulares no pgvector
          </div>
        </div>
      </div>

      {loading && !selectedRun ? (
        <div className="h-72 rounded-2xl bg-white border border-zinc-200 animate-pulse" />
      ) : !selectedRun ? (
        <div className="bg-white rounded-2xl border border-dashed border-indigo-300 p-10 text-center space-y-3">
          <BarChart3 className="w-10 h-10 text-indigo-400 mx-auto" />
          <h2 className="text-base font-bold text-zinc-900">
            Nenhuma bateria BI executada ainda para {activeTrackTitle}
          </h2>
          <p className="text-xs sm:text-sm text-zinc-600 max-w-lg mx-auto">
            Clique em <strong>Otimizar RAG Automaticamente</strong> lá em cima para o Agente
            Especialista testar todas as 5 estratégias, escolher a vencedora e gerar seus gráficos
            BI.
          </p>
        </div>
      ) : (
        <>
          {/* RELATÓRIO EXECUTIVO BI */}
          <section className="bg-white rounded-2xl border border-indigo-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-900">
                  Diagnóstico Executivo do Agente Especialista
                </h2>
              </div>
              <span className="text-[11px] font-mono text-zinc-500">
                {selectedRun.datasetSize} perguntas • {selectedRun.chunksIndexed} chunks •{' '}
                {selectedRun.durationMs}ms
              </span>
            </div>

            <div className="text-base sm:text-lg font-bold text-zinc-950">
              {selectedRun.executiveReport.headline}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed">
              <div className="rounded-xl bg-indigo-50/50 border border-indigo-100 p-3.5 space-y-1">
                <div className="font-bold text-indigo-950">Por que esta opção venceu</div>
                <p className="text-zinc-700">{selectedRun.executiveReport.winnerRationale}</p>
              </div>
              <div className="rounded-xl bg-emerald-50/50 border border-emerald-100 p-3.5 space-y-1">
                <div className="font-bold text-emerald-950">Ganho real nos seus estudos</div>
                <p className="text-zinc-700">{selectedRun.executiveReport.gainAnalysis}</p>
              </div>
              <div className="rounded-xl bg-amber-50/50 border border-amber-100 p-3.5 space-y-1">
                <div className="font-bold text-amber-950">Trade-offs (Qualidade vs. Tempo)</div>
                <p className="text-zinc-700">{selectedRun.executiveReport.tradeoffs}</p>
              </div>
            </div>

            {selectedRun.executiveReport.recommendations?.length > 0 && (
              <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-800">
                  <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                  Recomendações Práticas
                </div>
                <ul className="list-disc ml-5 space-y-1 text-xs text-zinc-700">
                  {selectedRun.executiveReport.recommendations.map((rec, i) => (
                    <li key={i}>{rec}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* GRÁFICOS BI */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Comparativo de Performance (6 Estratégias)
              </h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barChartData} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="Score BI" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Hit@K (%)" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Relevância (0-100)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Campeã vs. Baseline Simples (Radar)
              </h3>
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#e4e4e7" />
                    <PolarAngleAxis dataKey="axis" tick={{ fontSize: 11 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 9 }} />
                    <Radar
                      name={winnerMetric ? SHORT_LABEL_BY_STRATEGY[winnerMetric.strategy] : 'Campeã'}
                      dataKey="Campea"
                      stroke="#4f46e5"
                      fill="#4f46e5"
                      fillOpacity={0.35}
                    />
                    <Radar
                      name="Baseline (Lexical)"
                      dataKey="Baseline"
                      stroke="#94a3b8"
                      fill="#94a3b8"
                      fillOpacity={0.2}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* GRÁFICO DE LATÊNCIA + TABELA COMPARATIVA */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-zinc-600" />
                <h3 className="text-sm font-bold text-zinc-900">Latência Média (ms)</h3>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barChartData} layout="vertical" margin={{ left: 20, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" />
                    <XAxis type="number" tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="name" width={105} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="Latência (ms)" fill="#7c3aed" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3 overflow-x-auto">
              <h3 className="text-sm font-bold text-zinc-900">
                Ranking Técnico Completo (6 Configurações)
              </h3>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 pr-3">Estratégia</th>
                    <th className="py-2 px-2">Score BI</th>
                    <th className="py-2 px-2">Hit@K</th>
                    <th className="py-2 px-2">MRR</th>
                    <th className="py-2 px-2">Relev.</th>
                    <th className="py-2 px-2">Fidel.</th>
                    <th className="py-2 px-2">Latência</th>
                    <th className="py-2 pl-2 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {[...selectedRun.candidatesMetrics]
                    .sort((a, b) => b.compositeScore - a.compositeScore)
                    .map((m, idx) => {
                      const isWinner = m.strategy === selectedRun.winnerStrategy;
                      const isActiveNow = activeRagConfig?.strategy === m.strategy;
                      return (
                        <tr key={m.strategy} className={isWinner ? 'bg-indigo-50/40' : ''}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                              <span>#{idx + 1}</span>
                              <span>{m.label}</span>
                              {isWinner && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-semibold">
                                  Campeã
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-zinc-500">{m.judgeNotes}</div>
                          </td>
                          <td className="py-2.5 px-2 font-bold text-zinc-950">
                            {m.compositeScore}
                          </td>
                          <td className="py-2.5 px-2">{m.hitRatePercent}%</td>
                          <td className="py-2.5 px-2 font-mono">{m.mrr}</td>
                          <td className="py-2.5 px-2">{m.contextRelevanceScore}/10</td>
                          <td className="py-2.5 px-2">{m.faithfulnessScore}/10</td>
                          <td className="py-2.5 px-2 font-mono">{m.avgLatencyMs}ms</td>
                          <td className="py-2.5 pl-2 text-right">
                            <button
                              type="button"
                              disabled={isActiveNow || applyingStrategy === m.strategy}
                              onClick={() => handleApplyCandidate(m)}
                              className={cn(
                                'px-2.5 py-1 rounded-lg text-[11px] font-semibold',
                                isActiveNow
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-zinc-900 text-white hover:bg-zinc-800'
                              )}
                            >
                              {isActiveNow ? 'Ativa' : 'Aplicar'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>

          {/* AUDITORIA POR PERGUNTA + TRACE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200/90 p-5 space-y-3">
              <h3 className="text-sm font-bold text-zinc-900">
                Auditoria Linha a Linha (Campeã vs. Baseline)
              </h3>
              <div className="space-y-2">
                {selectedRun.perQuestionAudit.map((row) => {
                  const open = Boolean(expandedAudit[row.codigo]);
                  return (
                    <div
                      key={row.codigo}
                      className="rounded-xl border border-zinc-200 overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedAudit((p) => ({ ...p, [row.codigo]: !p[row.codigo] }))
                        }
                        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                            <span className="font-mono text-zinc-500">{row.codigo}</span>
                            <span className="truncate">{row.question}</span>
                          </div>
                          <div className="text-[11px] text-zinc-500 mt-0.5">{row.topicName}</div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0 text-[11px] font-semibold">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full',
                              row.baselineHit
                                ? 'bg-zinc-100 text-zinc-700'
                                : 'bg-rose-50 text-rose-700'
                            )}
                          >
                            Base: {row.baselineHit ? 'Hit' : 'Miss'}
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full',
                              row.winnerHit
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-rose-50 text-rose-700'
                            )}
                          >
                            {row.winnerHit ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            Campeã: {row.winnerHit ? 'Hit' : 'Miss'}
                          </span>
                          {open ? (
                            <ChevronUp className="w-4 h-4 text-zinc-400" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-zinc-400" />
                          )}
                        </div>
                      </button>

                      {open && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-zinc-100 bg-zinc-50/70 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="font-bold text-zinc-700 mb-1">
                              Chunks da Campeã ({winnerMetric?.label})
                            </div>
                            {row.winnerTopChunks.map((c, idx) => (
                              <div
                                key={idx}
                                className="mb-1.5 rounded-lg bg-white border border-emerald-200/80 p-2"
                              >
                                <div className="font-semibold text-emerald-900">
                                  #{idx + 1} {c.title} (cov {c.score}/10)
                                </div>
                                <p className="text-[11px] text-zinc-600 line-clamp-2">
                                  {c.preview}
                                </p>
                              </div>
                            ))}
                          </div>
                          <div>
                            <div className="font-bold text-zinc-700 mb-1">
                              Chunks do Baseline (Lexical)
                            </div>
                            {row.baselineTopChunks.map((c, idx) => (
                              <div
                                key={idx}
                                className="mb-1.5 rounded-lg bg-white border border-zinc-200 p-2"
                              >
                                <div className="font-semibold text-zinc-800">
                                  #{idx + 1} {c.title} (cov {c.score}/10)
                                </div>
                                <p className="text-[11px] text-zinc-600 line-clamp-2">
                                  {c.preview}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* HISTÓRICO & TRACE */}
            <aside className="lg:col-span-4 space-y-4">
              {trace.length > 0 && (
                <div className="bg-white rounded-2xl border border-indigo-200/80 p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                    <GitBranch className="w-3.5 h-3.5 text-indigo-600" />
                    Trace: rag_optimizer_graph
                  </div>
                  {trace.map((s, idx) => (
                    <div key={idx} className="text-[11.5px] flex justify-between gap-2 text-zinc-600">
                      <span>
                        <strong className="font-mono text-indigo-700">{s.node}</strong> — {s.summary}
                      </span>
                      <span className="font-mono text-zinc-400 shrink-0">{s.durationMs}ms</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900">
                    <Activity className="w-3.5 h-3.5 text-indigo-600" />
                    Histórico de Otimizações BI
                  </div>
                  <button
                    type="button"
                    onClick={() => loadBiData(targetTrackId)}
                    className="text-zinc-400 hover:text-zinc-700"
                    title="Recarregar"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto">
                  {runs.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRun(r)}
                      className={cn(
                        'w-full text-left p-2.5 rounded-xl border text-xs transition-colors',
                        selectedRun?.id === r.id
                          ? 'border-indigo-500 bg-indigo-50/50'
                          : 'border-zinc-100 hover:bg-zinc-50'
                      )}
                    >
                      <div className="flex items-center justify-between font-semibold text-zinc-900">
                        <span>{SHORT_LABEL_BY_STRATEGY[r.winnerStrategy]}</span>
                        <span className="text-emerald-700">
                          {r.gainPercent >= 0 ? '+' : ''}
                          {r.gainPercent}%
                        </span>
                      </div>
                      <div className="text-[10.5px] text-zinc-500 mt-0.5">
                        Score {r.winnerScore}/100 • {new Date(r.createdAt).toLocaleString('pt-BR')}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
