'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Brain,
  CheckCircle2,
  Database,
  Eye,
  FileText,
  GitBranch,
  HardDrive,
  Network,
  PenLine,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTrack } from '@/components/TrackContext';
import { cn } from '@/lib/utils';
import type { GraphTraceStep, KnowledgeDocType, KnowledgeDocument } from '@/types/domain';

interface VaultStatus {
  available: boolean;
  path: string;
  mode: 'local-bidirectional' | 'cloud-only';
  noteCount: number;
}

interface SyncReport {
  mode: string;
  vaultPath: string;
  importedFromObsidian: number;
  updatedFromObsidian: number;
  exportedToObsidian: number;
  skippedUnchanged: number;
  totalIndexed: number;
  warnings: string[];
}

const DOC_TYPE_BADGES: Record<KnowledgeDocType, { label: string; cls: string }> = {
  conceito: { label: 'Conceito', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  resumo: { label: 'Resumo', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  erro: { label: 'Erro / Pegadinha', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  syllabus: { label: 'Syllabus / Base', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  lei_norma: { label: 'Lei / Norma', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  codigo: { label: 'Código / Tech', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  moc: { label: 'MOC', cls: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
};

function renderMarkdownWithWikilinks(
  content: string,
  onSelectLink: (title: string) => void
) {
  const lines = content.replace(/^---[\s\S]*?---\n?/, '').split('\n');
  return lines.map((line, idx) => {
    if (line.startsWith('# ')) {
      return (
        <h1 key={idx} className="text-xl font-bold text-zinc-950 mt-2 mb-3">
          {line.slice(2)}
        </h1>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={idx} className="text-base font-bold text-zinc-900 mt-4 mb-1.5">
          {line.slice(3)}
        </h2>
      );
    }
    if (line.startsWith('### ')) {
      return (
        <h3 key={idx} className="text-sm font-semibold text-zinc-800 mt-3 mb-1">
          {line.slice(4)}
        </h3>
      );
    }

    const parts = line.split(/(\[\[[^\]]+\]\])/g);
    const renderedParts = parts.map((part, pIdx) => {
      if (part.startsWith('[[') && part.endsWith(']]')) {
        const inner = part.slice(2, -2);
        const [target, alias] = inner.split('|');
        return (
          <button
            key={pIdx}
            type="button"
            onClick={() => onSelectLink(target.trim())}
            className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded-md bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-200 text-xs font-semibold transition-colors"
          >
            {alias ? alias.trim() : target.trim()}
          </button>
        );
      }
      return <span key={pIdx}>{part}</span>;
    });

    if (line.trim().startsWith('- ')) {
      return (
        <li key={idx} className="ml-5 list-disc text-sm text-zinc-700 leading-relaxed">
          {renderedParts}
        </li>
      );
    }

    if (!line.trim()) return <div key={idx} className="h-2" />;
    return (
      <p key={idx} className="text-sm text-zinc-700 leading-relaxed">
        {renderedParts}
      </p>
    );
  });
}

function KnowledgeGraphView({
  documents,
  selectedId,
  onSelectDoc,
}: {
  documents: KnowledgeDocument[];
  selectedId: string | null;
  onSelectDoc: (doc: KnowledgeDocument) => void;
}) {
  const { nodes, edges } = useMemo(() => {
    const visible = documents.slice(0, 36);
    const cx = 360;
    const cy = 220;
    const radius = Math.min(175, Math.max(95, visible.length * 6));
    const docByKey = new Map<string, number>();

    const computedNodes = visible.map((doc, idx) => {
      const angle = (idx / Math.max(1, visible.length)) * Math.PI * 2;
      const r = doc.docType === 'moc' ? radius * 0.45 : radius;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      docByKey.set(doc.title.toLowerCase(), idx);
      const fileKey = doc.relativePath.split('/').pop()?.replace(/\.md$/i, '').toLowerCase();
      if (fileKey) docByKey.set(fileKey, idx);
      return { doc, x, y, idx };
    });

    const computedEdges: Array<{ from: number; to: number }> = [];
    computedNodes.forEach((node) => {
      for (const link of node.doc.wikilinks) {
        const targetIdx = docByKey.get(link.toLowerCase());
        if (targetIdx !== undefined && targetIdx !== node.idx) {
          computedEdges.push({ from: node.idx, to: targetIdx });
        }
      }
    });

    return { nodes: computedNodes, edges: computedEdges };
  }, [documents]);

  if (documents.length === 0) {
    return (
      <div className="h-96 flex flex-col items-center justify-center text-center text-zinc-500 text-sm p-6">
        <Network className="w-10 h-10 text-zinc-300 mb-2" />
        Nenhuma nota indexada ainda. Crie sua primeira nota ou use <strong>Destilar com LangGraph</strong>!
      </div>
    );
  }

  const colorForType = (t: KnowledgeDocType) => {
    switch (t) {
      case 'erro':
        return '#e11d48';
      case 'syllabus':
        return '#059669';
      case 'moc':
        return '#4f46e5';
      case 'lei_norma':
        return '#d97706';
      default:
        return '#7c3aed';
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-zinc-950 text-zinc-100 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-400">
        <span>Grafo do Segundo Cérebro ({nodes.length} nós • {edges.length} conexões [[wikilink]])</span>
        <span>Clique em um nó para abrir a nota</span>
      </div>
      <svg viewBox="0 0 720 440" className="w-full h-[420px] select-none">
        {edges.map((e, i) => {
          const a = nodes[e.from];
          const b = nodes[e.to];
          if (!a || !b) return null;
          return (
            <line
              key={i}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              stroke="rgba(161,161,170,0.35)"
              strokeWidth={1.2}
            />
          );
        })}

        {nodes.map((n) => {
          const isSel = n.doc.id === selectedId;
          return (
            <g
              key={n.doc.id}
              onClick={() => onSelectDoc(n.doc)}
              className="cursor-pointer group"
            >
              <circle
                cx={n.x}
                cy={n.y}
                r={isSel ? 10 : n.doc.docType === 'moc' ? 9 : 6.5}
                fill={colorForType(n.doc.docType)}
                stroke={isSel ? '#ffffff' : 'rgba(255,255,255,0.25)'}
                strokeWidth={isSel ? 2.5 : 1}
              />
              <text
                x={n.x}
                y={n.y + 18}
                textAnchor="middle"
                className="fill-zinc-300 text-[9.5px] font-medium pointer-events-none"
              >
                {n.doc.title.slice(0, 22)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function CerebroPage() {
  const { tracks, activeTrackId, activeTrack } = useTrack();

  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [vaultStatus, setVaultStatus] = useState<VaultStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState<string>('all');
  const [selectedDoc, setSelectedDoc] = useState<KnowledgeDocument | null>(null);
  const [viewMode, setViewMode] = useState<'preview' | 'edit' | 'graph' | 'distill'>('preview');

  // Editor state
  const [editContent, setEditContent] = useState('');
  const [savingDoc, setSavingDoc] = useState(false);

  // Nova nota manual
  const [showNewNote, setShowNewNote] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<KnowledgeDocType>('conceito');
  const [newTags, setNewTags] = useState('');
  const [newBody, setNewBody] = useState('');

  // Destilador LangGraph
  const [distillTitle, setDistillTitle] = useState('');
  const [distillRaw, setDistillRaw] = useState('');
  const [distilling, setDistilling] = useState(false);
  const [distillTrace, setDistillTrace] = useState<GraphTraceStep[]>([]);
  const [distillStatus, setDistillStatus] = useState<string | null>(null);

  const loadVaultAndDocs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (activeTrackId && activeTrackId !== 'all') qs.set('trackId', activeTrackId);
      if (docTypeFilter !== 'all') qs.set('docType', docTypeFilter);
      if (search.trim()) qs.set('q', search.trim());

      const [docsRes, statusRes] = await Promise.all([
        fetch(`/api/brain/documents?${qs.toString()}`),
        fetch('/api/brain/sync'),
      ]);

      if (docsRes.ok) {
        const d = (await docsRes.json()) as { documents?: KnowledgeDocument[] };
        const list = d.documents ?? [];
        setDocuments(list);
        setSelectedDoc((prev) => {
          if (prev) {
            const refreshed = list.find((item) => item.id === prev.id);
            if (refreshed) return refreshed;
          }
          return list[0] ?? null;
        });
      }
      if (statusRes.ok) {
        const s = (await statusRes.json()) as { status?: VaultStatus };
        if (s.status) setVaultStatus(s.status);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTrackId, docTypeFilter, search]);

  useEffect(() => {
    void loadVaultAndDocs();
  }, [loadVaultAndDocs]);

  useEffect(() => {
    if (selectedDoc) {
      setEditContent(selectedDoc.contentMd);
    }
  }, [selectedDoc]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const res = await fetch('/api/brain/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackId: activeTrackId }),
      });
      const data = (await res.json()) as { report?: SyncReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Erro ao sincronizar Obsidian.');
      }
      const r = data.report;
      setSyncMsg(
        `Sync (${r.mode}): +${r.importedFromObsidian} importadas do Obsidian, ${r.updatedFromObsidian} atualizadas, ${r.exportedToObsidian} exportadas para o disco.`
      );
      await loadVaultAndDocs();
    } catch (err) {
      setSyncMsg(err instanceof Error ? err.message : 'Falha ao sincronizar.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedDoc) return;
    setSavingDoc(true);
    try {
      const res = await fetch(`/api/brain/documents/${selectedDoc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentMd: editContent }),
      });
      if (res.ok) {
        const data = (await res.json()) as { document: KnowledgeDocument };
        setSelectedDoc(data.document);
        setViewMode('preview');
        await loadVaultAndDocs();
      }
    } finally {
      setSavingDoc(false);
    }
  };

  const handleCreateManualNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDoc(true);
    try {
      const targetTrack = activeTrackId === 'all' ? 'ireb-cpre-fl' : activeTrackId;
      const res = await fetch('/api/brain/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: targetTrack,
          title: newTitle,
          docType: newType,
          tags: newTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          bodyMarkdown: newBody,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { document: KnowledgeDocument };
        setShowNewNote(false);
        setNewTitle('');
        setNewBody('');
        setNewTags('');
        setSelectedDoc(data.document);
        setViewMode('preview');
        await loadVaultAndDocs();
      }
    } finally {
      setSavingDoc(false);
    }
  };

  const handleDeleteDoc = async (doc: KnowledgeDocument) => {
    if (!window.confirm(`Excluir a nota "${doc.title}"?`)) return;
    const res = await fetch(`/api/brain/documents/${doc.id}`, { method: 'DELETE' });
    if (res.ok) {
      setSelectedDoc(null);
      await loadVaultAndDocs();
    }
  };

  const handleDistill = async (e: React.FormEvent) => {
    e.preventDefault();
    setDistilling(true);
    setDistillStatus(null);
    setDistillTrace([]);
    try {
      const targetTrack = activeTrackId === 'all' ? tracks[0]?.id ?? 'ireb-cpre-fl' : activeTrackId;
      const res = await fetch('/api/brain/distill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackId: targetTrack,
          mode: 'from_raw_content',
          preferredTitle: distillTitle || undefined,
          rawContent: distillRaw,
        }),
      });
      const data = (await res.json()) as {
        result?: {
          document: KnowledgeDocument | null;
          title: string;
          relativePath: string;
          writtenToLocalVault: boolean;
          trace: GraphTraceStep[];
        };
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || 'Erro ao destilar conteúdo.');
      }
      setDistillTrace(data.result.trace);
      setDistillStatus(
        `Nota "${data.result.title}" criada em ${data.result.relativePath}${
          data.result.writtenToLocalVault ? ' (Obsidian + Supabase)' : ''
        }.`
      );
      setDistillRaw('');
      setDistillTitle('');
      await loadVaultAndDocs();
      if (data.result.document) {
        setSelectedDoc(data.result.document);
      }
    } catch (err) {
      setDistillStatus(err instanceof Error ? err.message : 'Erro ao destilar.');
    } finally {
      setDistilling(false);
    }
  };

  const handleUploadTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDistillTitle((prev) => prev || file.name.replace(/\.(md|txt)$/i, ''));
    setDistillRaw(text);
  };

  const handleSelectWikilink = (target: string) => {
    const found = documents.find(
      (d) =>
        d.title.toLowerCase() === target.toLowerCase() ||
        d.relativePath.toLowerCase().includes(target.toLowerCase())
    );
    if (found) {
      setSelectedDoc(found);
      setViewMode('preview');
    } else {
      setSearch(target);
    }
  };

  const isLocalVault = Boolean(vaultStatus?.available);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-violet-50 text-violet-700 text-xs font-semibold mb-2">
            <Brain className="w-3.5 h-3.5" />
            {isLocalVault ? 'Segundo Cérebro • Obsidian + Supabase' : 'Segundo Cérebro • Supabase'}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            {isLocalVault ? 'Obsidian Hub' : 'Segundo Cérebro'}
            {activeTrack ? ` — ${activeTrack.title}` : ''}
          </h1>
          <div className="text-xs sm:text-sm text-zinc-600 mt-1 flex flex-wrap items-center gap-2">
            {isLocalVault && vaultStatus?.path ? (
              <>
                <span className="inline-flex items-center gap-1 font-mono text-xs bg-zinc-100 px-2 py-0.5 rounded">
                  <HardDrive className="w-3.5 h-3.5 text-zinc-500" />
                  {vaultStatus.path}
                </span>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                  Vault local conectado ({vaultStatus.noteCount} .md)
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                <Database className="w-3 h-3" />
                Base na Nuvem • Supabase ({documents.length} notas)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewNote((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800"
          >
            <Plus className="w-4 h-4" />
            Nova Nota
          </button>
          {isLocalVault ? (
            <button
              type="button"
              disabled={syncing}
              onClick={handleSync}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', syncing && 'animate-spin')} />
              {syncing ? 'Sincronizando...' : 'Sincronizar Obsidian'}
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadVaultAndDocs()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              {loading ? 'Atualizando...' : 'Atualizar'}
            </button>
          )}
        </div>
      </div>

      {syncMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{syncMsg}</span>
        </div>
      )}

      {/* Formulário rápido de nova nota */}
      {showNewNote && (
        <form
          onSubmit={handleCreateManualNote}
          className="bg-white rounded-2xl border border-violet-200 p-5 space-y-3"
        >
          <div className="text-sm font-bold text-zinc-900">
            {isLocalVault
              ? 'Criar Nota Direto no Obsidian + Supabase'
              : 'Criar Nota no Segundo Cérebro (Supabase)'}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Título da nota (ex.: Controle de Concorrência MVCC)"
              className="sm:col-span-2 rounded-xl border border-zinc-300 px-3 py-2 text-sm"
            />
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as KnowledgeDocType)}
              className="rounded-xl border border-zinc-300 px-3 py-2 text-sm bg-white"
            >
              <option value="conceito">Conceito</option>
              <option value="resumo">Resumo</option>
              <option value="erro">Erro / Pegadinha</option>
              <option value="lei_norma">Lei / Norma</option>
              <option value="codigo">Código / Tech</option>
            </select>
          </div>
          <input
            value={newTags}
            onChange={(e) => setNewTags(e.target.value)}
            placeholder="Tags separadas por vírgula (ex.: postgres, transacoes, concurso)"
            className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={5}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Escreva em Markdown. Use [[Outra Nota]] para conectar no grafo!"
            className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm font-mono"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewNote(false)}
              className="px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingDoc}
              className="px-4 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
            >
              {savingDoc ? 'Salvando...' : 'Salvar Nota'}
            </button>
          </div>
        </form>
      )}

      {/* Workspace em 2 colunas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Lista lateral de notas */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-zinc-200/90 p-4 flex flex-col max-h-[680px]">
          <div className="space-y-2.5 pb-3 border-b border-zinc-100">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar no Segundo Cérebro..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-violet-500/20"
              />
            </div>
            <select
              value={docTypeFilter}
              onChange={(e) => setDocTypeFilter(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 px-3 py-1.5 text-xs bg-zinc-50"
            >
              <option value="all">Todos os tipos ({documents.length})</option>
              <option value="conceito">Conceito</option>
              <option value="syllabus">Syllabus / Base</option>
              <option value="erro">Erros / Pegadinhas</option>
              <option value="resumo">Resumos</option>
              <option value="lei_norma">Leis / Normas</option>
              <option value="codigo">Código / Tech</option>
              <option value="moc">MOC (Mapas)</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto mt-3 space-y-1.5 pr-1">
            {loading ? (
              <div className="text-xs text-zinc-400 p-4 text-center">Carregando notas...</div>
            ) : documents.length === 0 ? (
              <div className="text-xs text-zinc-500 p-4 text-center space-y-2">
                <p>Nenhuma nota indexada no Supabase para esta trilha.</p>
                {isLocalVault ? (
                  <p>
                    Clique em <strong>Sincronizar Obsidian</strong> acima para importar as notas do seu disco.
                  </p>
                ) : (
                  <p>
                    Crie uma nova nota acima ou use <strong>Destilar com LangGraph</strong> para popular o Segundo Cérebro.
                  </p>
                )}
              </div>
            ) : (
              documents.map((doc) => {
                const badge = DOC_TYPE_BADGES[doc.docType] ?? DOC_TYPE_BADGES.conceito;
                const isSelected = selectedDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      setSelectedDoc(doc);
                      if (viewMode === 'graph' || viewMode === 'distill') setViewMode('preview');
                    }}
                    className={cn(
                      'w-full text-left p-3 rounded-xl border transition-all',
                      isSelected
                        ? 'border-violet-500 bg-violet-50/50'
                        : 'border-zinc-100 hover:border-zinc-200 hover:bg-zinc-50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'text-[10px] font-semibold px-1.5 py-0.5 rounded border',
                          badge.cls
                        )}
                      >
                        {badge.label}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        {doc.wikilinks.length} links
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-zinc-900 mt-1.5 line-clamp-1">
                      {doc.title}
                    </div>
                    <div className="text-[10.5px] font-mono text-zinc-400 truncate mt-0.5">
                      {doc.relativePath}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Painel principal (Preview / Edit / Graph / Destilar) */}
        <section className="lg:col-span-8 bg-white rounded-2xl border border-zinc-200/90 p-5 flex flex-col min-h-[560px]">
          {/* Barra de abas */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-zinc-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
                  viewMode === 'preview'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100'
                )}
              >
                <Eye className="w-3.5 h-3.5" />
                Leitura
              </button>
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
                  viewMode === 'edit'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100'
                )}
              >
                <PenLine className="w-3.5 h-3.5" />
                Editar .md
              </button>
              <button
                type="button"
                onClick={() => setViewMode('graph')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
                  viewMode === 'graph'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100'
                )}
              >
                <Network className="w-3.5 h-3.5" />
                {isLocalVault ? 'Grafo Obsidian' : 'Grafo do Conhecimento'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('distill')}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold',
                  viewMode === 'distill'
                    ? 'bg-violet-600 text-white'
                    : 'text-violet-700 bg-violet-50 hover:bg-violet-100'
                )}
              >
                <Sparkles className="w-3.5 h-3.5" />
                Destilar com LangGraph
              </button>
            </div>

            {selectedDoc && (viewMode === 'preview' || viewMode === 'edit') && (
              <button
                type="button"
                onClick={() => handleDeleteDoc(selectedDoc)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50"
                title="Excluir nota"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex-1 pt-4">
            {viewMode === 'graph' ? (
              <KnowledgeGraphView
                documents={documents}
                selectedId={selectedDoc?.id ?? null}
                onSelectDoc={(doc) => {
                  setSelectedDoc(doc);
                  setViewMode('preview');
                }}
              />
            ) : viewMode === 'distill' ? (
              <form onSubmit={handleDistill} className="space-y-4">
                <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-3.5 text-xs text-violet-900">
                  <strong>Pipeline LangGraph (`obsidian_distiller_graph`):</strong>{' '}
                  descobre títulos existentes na trilha → sintetiza nota atômica estruturada com{' '}
                  <code>[[wikilinks]]</code> →{' '}
                  {isLocalVault ? 'grava no Vault local e no Supabase.' : 'salva diretamente no Supabase.'}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Título desejado (opcional — IA sugere se vazio)
                    </label>
                    <input
                      value={distillTitle}
                      onChange={(e) => setDistillTitle(e.target.value)}
                      placeholder="Ex.: Princípios do Direito Administrativo (LIMPE)"
                      className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Ou carregue arquivo (.md / .txt)
                    </label>
                    <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer">
                      <Upload className="w-4 h-4 text-violet-600" />
                      Selecionar arquivo de texto
                      <input
                        type="file"
                        accept=".md,.txt,.markdown"
                        onChange={handleUploadTextFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Conteúdo bruto (trecho de aula, documentação, lei, PDF copiado) *
                  </label>
                  <textarea
                    required
                    rows={9}
                    value={distillRaw}
                    onChange={(e) => setDistillRaw(e.target.value)}
                    placeholder="Cole aqui o material de estudo que o LangGraph deve transformar em nota atômica conectada no seu Segundo Cérebro..."
                    className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="submit"
                    disabled={distilling}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    <Sparkles className={cn('w-4 h-4', distilling && 'animate-spin')} />
                    {distilling
                      ? 'Destilando com LangGraph...'
                      : isLocalVault
                        ? 'Destilar e Salvar no Obsidian'
                        : 'Destilar e Salvar no Segundo Cérebro'}
                  </button>
                </div>

                {distillStatus && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800">
                    {distillStatus}
                  </div>
                )}

                {distillTrace.length > 0 && (
                  <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                      <GitBranch className="w-3.5 h-3.5 text-violet-600" />
                      Trace de Execução
                    </div>
                    {distillTrace.map((t, i) => (
                      <div key={i} className="text-xs flex justify-between gap-2">
                        <span>
                          <strong className="font-mono text-violet-700">{t.node}</strong>: {t.summary}
                        </span>
                        <span className="font-mono text-zinc-400">{t.durationMs}ms</span>
                      </div>
                    ))}
                  </div>
                )}
              </form>
            ) : !selectedDoc ? (
              <div className="h-80 flex flex-col items-center justify-center text-center text-zinc-500 text-sm">
                <FileText className="w-10 h-10 text-zinc-300 mb-2" />
                {isLocalVault ? (
                  <span>
                    Selecione uma nota ao lado, clique em <strong>Sincronizar Obsidian</strong> ou use{' '}
                    <strong>Destilar com LangGraph</strong>.
                  </span>
                ) : (
                  <span>
                    Selecione uma nota ao lado ou use <strong>Destilar com LangGraph</strong>.
                  </span>
                )}
              </div>
            ) : viewMode === 'edit' ? (
              <div className="space-y-3">
                <div className="text-xs font-mono text-zinc-500">{selectedDoc.relativePath}</div>
                <textarea
                  rows={18}
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 p-3 text-xs font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500/20"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setViewMode('preview')}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={savingDoc}
                    onClick={handleSaveEdit}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingDoc
                      ? 'Salvando...'
                      : isLocalVault
                        ? 'Salvar (Obsidian + Nuvem)'
                        : 'Salvar no Supabase'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100">
                  <div>
                    <div className="text-xs font-mono text-zinc-400">{selectedDoc.relativePath}</div>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      {selectedDoc.tags.map((tag) => (
                        <span
                          key={tag}
                          className="text-[10.5px] px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="prose-sm max-w-none">
                  {renderMarkdownWithWikilinks(selectedDoc.contentMd, handleSelectWikilink)}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
