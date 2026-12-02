import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { splitIntoRagChunks } from '@/lib/ai/langchain/chunker';
import { buildLocalHashEmbedding768, toPgVectorLiteral } from '@/lib/ai/langchain/embeddings';

export type RetrievalScope =
  | 'official_core'
  | 'foundation_supplement'
  | 'advanced'
  | 'needs_review'
  | 'assessment_reference'
  | 'provenance'
  | 'catalog_only';

export interface EvidenceProvenance {
  sourceId: string;
  recordId: string;
  title: string;
  authors: string[];
  publisher: string;
  sourceVersion: string;
  syllabusTarget: string;
  language: string;
  license: string;
  licenseUrl: string | null;
  rightsEvidenceUrl: string | null;
  sourceUrl: string | null;
  rawPath: string | null;
  isOfficial: boolean;
  ragIngest: boolean;
  retrievalScope: RetrievalScope;
  educationalUnits: string[];
  alignmentStatus: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  slideNumber: number | null;
  timestampStart: number | null;
  timestampEnd: number | null;
  sha256: string | null;
  textSha256: string | null;
  qualityFlags: string[];
}

export interface CprePackageRecord {
  record_id: string;
  source_id: string;
  segment_type: string;
  page_start?: number | null;
  page_end?: number | null;
  slide_number?: number | null;
  timestamp_start?: number | null;
  timestamp_end?: number | null;
  text: string;
  text_sha256?: string;
  source_url?: string | null;
  raw_path?: string | null;
  license?: string;
  language?: string;
  educational_units?: string[];
  official?: boolean;
  retrieval_scope: RetrievalScope;
  rag_ingest: boolean;
  quality_flags?: string[];
  title?: string;
  authors?: string[];
  publisher?: string;
  source_version?: string;
  license_url?: string | null;
  rights_evidence_url?: string | null;
  syllabus_target?: string;
  alignment_status?: string;
}

export interface CpreSourceCatalogEntry {
  source_id: string;
  title?: string;
  authors?: string[];
  publisher?: string;
  version?: string;
  source_version?: string;
  syllabus_target?: string;
  language?: string;
  license?: string;
  license_url?: string | null;
  rights_evidence_url?: string | null;
  license_evidence_url?: string | null;
  source_url?: string | null;
  url?: string | null;
  raw_path?: string | null;
  sha256?: string | null;
  official?: boolean;
  rag_ingest?: boolean;
  retrieval_scope?: RetrievalScope;
  rights_notes?: string;
  verified_on?: string | null;
  educational_units?: string[];
  page_count?: number;
}

export interface PackageImportSummary {
  importedAt: string;
  packageName: string;
  validationPassed: boolean;
  accepted_foundation_sources: number;
  accepted_foundation_records: number;
  accepted_advanced_sources: number;
  accepted_advanced_records: number;
  accepted_total_records: number;
  pending_review_sources: number;
  pending_review_records: number;
  rejected_or_excluded_sources: number;
  rejected_or_excluded_records: number;
  evaluation_cases_separated: number;
  total_catalog_sources: number;
  errors: string[];
}

export interface PackageCandidateItem {
  key: string;
  title: string;
  docType: string;
  relativePath: string;
  content: string;
  tags: string[];
  wikilinks: string[];
  source: string;
  embedding: number[];
  topicIds: string[];
  provenance: EvidenceProvenance;
}

export interface IncrementalPackageSyncReport {
  trackId: string;
  sourcesChecked: number;
  sourcesApproved: number;
  sourcesPendingReview: number;
  sourcesChangedForReview: string[];
  chunksUpserted: number;
  chunksSkippedExisting: number;
  chunksSoftBlocked: number;
  warnings: string[];
}

const EU_TO_TOPIC_IDS: Record<string, string[]> = {
  EU1: ['fundamentos-er'],
  EU2: ['fundamentos-er'],
  EU3: ['documentacao-qualidade', 'modelagem-prototipacao'],
  EU4: ['elicitacao-conflitos'],
  EU5: ['processos-ferramentas'],
  EU6: ['gerenciamento-requisitos'],
  EU7: ['validacao-verificacao', 'processos-ferramentas'],
};

const ELIGIBLE_PACKAGE_SCOPES = new Set<RetrievalScope>([
  'foundation_supplement',
  'advanced',
]);

let cachedCatalog: CpreSourceCatalogEntry[] | null = null;
let cachedImportReport: PackageImportSummary | null = null;
let cachedBuiltCandidates: PackageCandidateItem[] | null = null;

function getPackageBaseDir(): string {
  return path.join(process.cwd(), 'data', 'knowledge', 'cpre-fl-rag-package');
}

function formatMmSs(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatEvidenceLocator(p: Partial<EvidenceProvenance>): string {
  if (typeof p.pageStart === 'number' && p.pageStart > 0) {
    if (typeof p.pageEnd === 'number' && p.pageEnd > p.pageStart) {
      return `p. ${p.pageStart}–${p.pageEnd}`;
    }
    return `p. ${p.pageStart}`;
  }
  if (typeof p.slideNumber === 'number' && p.slideNumber > 0) {
    return `lâmina ${p.slideNumber}`;
  }
  if (typeof p.timestampStart === 'number' && p.timestampStart >= 0) {
    const startFmt = formatMmSs(p.timestampStart);
    const endFmt =
      typeof p.timestampEnd === 'number' && p.timestampEnd >= p.timestampStart
        ? formatMmSs(p.timestampEnd)
        : startFmt;
    return p.sourceUrl ? `${startFmt}–${endFmt} (${p.sourceUrl})` : `${startFmt}–${endFmt}`;
  }
  return 'localizador indisponível';
}

export function formatEvidenceCitation(p: Partial<EvidenceProvenance>): string {
  const title = p.title || p.sourceId || 'Fonte não identificada';
  const locator = formatEvidenceLocator(p);
  const parts: string[] = [title];
  if (p.authors && p.authors.length > 0) {
    parts.push(p.authors.join(', '));
  } else if (p.publisher) {
    parts.push(p.publisher);
  }
  if (p.sourceVersion) {
    parts.push(`versão ${p.sourceVersion}`);
  }
  if (p.license) {
    parts.push(p.license);
  }
  parts.push(locator);
  return parts.join(' • ');
}

export function loadCpreCatalogSources(): CpreSourceCatalogEntry[] {
  if (cachedCatalog) return cachedCatalog;
  const filePath = path.join(getPackageBaseDir(), 'catalogo', 'fontes.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as { sources?: CpreSourceCatalogEntry[] };
    cachedCatalog = Array.isArray(parsed.sources) ? parsed.sources : [];
    return cachedCatalog;
  } catch {
    return [];
  }
}

export function loadCprePackageImportReport(): PackageImportSummary | null {
  if (cachedImportReport) return cachedImportReport;
  const filePath = path.join(getPackageBaseDir(), 'import-report.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    cachedImportReport = JSON.parse(raw) as PackageImportSummary;
    return cachedImportReport;
  } catch {
    return null;
  }
}

function mapEusToTopicIds(eus: string[]): string[] {
  const out = new Set<string>();
  for (const eu of eus) {
    const key = eu.replace(/\s+/g, '').toUpperCase();
    for (const tid of EU_TO_TOPIC_IDS[key] ?? []) {
      out.add(tid);
    }
  }
  return Array.from(out);
}

function buildAllEligiblePackageCandidates(): PackageCandidateItem[] {
  if (cachedBuiltCandidates) return cachedBuiltCandidates;

  const corpusPath = path.join(getPackageBaseDir(), 'corpus-eligible.jsonl');
  if (!fs.existsSync(corpusPath)) {
    cachedBuiltCandidates = [];
    return cachedBuiltCandidates;
  }

  const catalogById = new Map<string, CpreSourceCatalogEntry>();
  for (const entry of loadCpreCatalogSources()) {
    catalogById.set(entry.source_id, entry);
  }

  const lines = fs
    .readFileSync(corpusPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: PackageCandidateItem[] = [];
  const seenKeys = new Set<string>();

  for (const line of lines) {
    let rec: CprePackageRecord;
    try {
      rec = JSON.parse(line) as CprePackageRecord;
    } catch {
      continue;
    }

    // Dupla trava de elegibilidade e escopo: bloqueia needs_review, catalog_only, assessment_reference e provenance
    if (rec.rag_ingest !== true || !ELIGIBLE_PACKAGE_SCOPES.has(rec.retrieval_scope)) {
      continue;
    }

    const cat = catalogById.get(rec.source_id);
    if (cat && (cat.rag_ingest !== true || !ELIGIBLE_PACKAGE_SCOPES.has(cat.retrieval_scope ?? rec.retrieval_scope))) {
      continue;
    }

    const cleanText = (rec.text || '').trim();
    if (cleanText.length < 20) continue;

    const eus = rec.educational_units ?? cat?.educational_units ?? [];
    const topicIds = mapEusToTopicIds(eus);
    const title = rec.title || cat?.title || rec.source_id;
    const locator = formatEvidenceLocator({
      pageStart: rec.page_start ?? null,
      pageEnd: rec.page_end ?? null,
      slideNumber: rec.slide_number ?? null,
      timestampStart: rec.timestamp_start ?? null,
      timestampEnd: rec.timestamp_end ?? null,
      sourceUrl: rec.source_url ?? cat?.source_url ?? null,
    });

    const subTexts =
      cleanText.length <= 1800
        ? [cleanText]
        : splitIntoRagChunks(cleanText, {
            chunkSize: 1400,
            chunkOverlap: 180,
            defaultChapterTitle: `${title} (${locator})`,
          }).map((c) => c.content);

    for (let idx = 0; idx < subTexts.length; idx++) {
      const piece = subTexts[idx].trim();
      if (!piece) continue;

      const key =
        subTexts.length === 1 ? `pkg:${rec.record_id}` : `pkg:${rec.record_id}#${idx}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      const provenance: EvidenceProvenance = {
        sourceId: rec.source_id,
        recordId: subTexts.length === 1 ? rec.record_id : `${rec.record_id}#${idx}`,
        title,
        authors: rec.authors ?? cat?.authors ?? [],
        publisher: rec.publisher ?? cat?.publisher ?? '',
        sourceVersion: rec.source_version ?? cat?.source_version ?? cat?.version ?? '',
        syllabusTarget: rec.syllabus_target ?? cat?.syllabus_target ?? '3.3.0',
        language: rec.language ?? cat?.language ?? 'en',
        license: rec.license ?? cat?.license ?? '',
        licenseUrl: rec.license_url ?? cat?.license_url ?? null,
        rightsEvidenceUrl:
          rec.rights_evidence_url ?? cat?.rights_evidence_url ?? cat?.license_evidence_url ?? null,
        sourceUrl: rec.source_url ?? cat?.source_url ?? cat?.url ?? null,
        rawPath: rec.raw_path ?? cat?.raw_path ?? null,
        isOfficial: rec.official === true || cat?.official === true,
        ragIngest: true,
        retrievalScope: rec.retrieval_scope,
        educationalUnits: eus,
        alignmentStatus: rec.alignment_status ?? 'thematic_not_objective_audited',
        pageStart: rec.page_start ?? null,
        pageEnd: rec.page_end ?? null,
        slideNumber: rec.slide_number ?? null,
        timestampStart: rec.timestamp_start ?? null,
        timestampEnd: rec.timestamp_end ?? null,
        sha256: cat?.sha256 ?? null,
        textSha256: rec.text_sha256 ?? null,
        qualityFlags: rec.quality_flags ?? [],
      };

      const taggedHeader = `[${title} | ${locator} | ${eus.join(', ') || 'CPRE'}]`;
      const fullContent = `${taggedHeader}\n${piece}`;
      const tags = Array.from(
        new Set([
          'cpre-package',
          rec.retrieval_scope,
          provenance.language,
          ...eus.map((u) => u.toLowerCase()),
          ...topicIds,
        ])
      );

      const emb = buildLocalHashEmbedding768(`${title}\n${eus.join(' ')}\n${piece}`);

      items.push({
        key,
        title: `${title} (${locator})`,
        docType: 'resumo',
        relativePath: rec.raw_path
          ? `data/knowledge/cpre-fl-rag-package/${rec.raw_path}`
          : `10-Trilhas/ireb-cpre-fl/Materiais/_MOC-Biblioteca-Academica-IREB.md`,
        content: fullContent,
        tags,
        wikilinks: ['_MOC-Biblioteca-Academica-IREB'],
        source: `cpre_package:${rec.source_id}`,
        embedding: emb,
        topicIds,
        provenance,
      });
    }
  }

  cachedBuiltCandidates = items;
  return cachedBuiltCandidates;
}

export function loadCprePackageCandidates(options: {
  includeAdvanced?: boolean;
  topicId?: string | null;
} = {}): Array<
  Omit<PackageCandidateItem, 'topicIds'> & {
    topicMatch: boolean;
  }
> {
  const includeAdvanced = options.includeAdvanced === true;
  const topicId = options.topicId ?? null;
  const all = buildAllEligiblePackageCandidates();

  return all
    .filter((item) => {
      if (item.provenance.ragIngest !== true) return false;
      if (item.provenance.retrievalScope === 'foundation_supplement') return true;
      if (item.provenance.retrievalScope === 'advanced') return includeAdvanced;
      return false;
    })
    .map(({ topicIds, ...rest }) => ({
      ...rest,
      topicMatch: Boolean(topicId && topicIds.includes(topicId)),
    }));
}

export async function syncCprePackageIncrementalToSupabase(
  supabase: SupabaseClient,
  userId: string
): Promise<IncrementalPackageSyncReport> {
  const trackId = 'ireb-cpre-fl';
  const catalog = loadCpreCatalogSources();
  const candidates = buildAllEligiblePackageCandidates();
  const warnings: string[] = [];
  const changedForReview: string[] = [];

  // 1. Consulta estado atual do catálogo para detectar alterações de hash/licença/exclusões
  const { data: existingRegRows, error: regReadErr } = await supabase
    .from('rag_source_registry')
    .select('source_id, sha256, license, retrieval_scope, review_status, rag_ingest')
    .eq('user_id', userId)
    .eq('track_id', trackId);

  if (regReadErr) {
    warnings.push(`Aviso ao ler rag_source_registry: ${regReadErr.message}`);
  }

  const existingById = new Map<
    string,
    {
      source_id: string;
      sha256: string | null;
      license: string;
      retrieval_scope: string;
      review_status: string;
      rag_ingest: boolean;
    }
  >();
  for (const row of existingRegRows ?? []) {
    existingById.set(String(row.source_id), {
      source_id: String(row.source_id),
      sha256: row.sha256 ? String(row.sha256) : null,
      license: String(row.license ?? ''),
      retrieval_scope: String(row.retrieval_scope ?? ''),
      review_status: String(row.review_status ?? 'pending_review'),
      rag_ingest: Boolean(row.rag_ingest),
    });
  }

  const nowIso = new Date().toISOString();
  const catalogIds = new Set(catalog.map((s) => s.source_id));
  const pendingReviewSourcesSet = new Set<string>();
  const chunkCountBySource = new Map<string, number>();

  for (const item of candidates) {
    chunkCountBySource.set(
      item.provenance.sourceId,
      (chunkCountBySource.get(item.provenance.sourceId) ?? 0) + 1
    );
  }

  let sourcesApproved = 0;
  let sourcesPendingReview = 0;
  let chunksSoftBlocked = 0;

  // Detecta fontes modificadas (sha256 ou licença mudou) antes de reativar
  const registryUpsertRows: Array<Record<string, unknown>> = [];
  for (const entry of catalog) {
    const prev = existingById.get(entry.source_id);
    const scope = entry.retrieval_scope ?? 'catalog_only';
    const eligible = entry.rag_ingest === true && ELIGIBLE_PACKAGE_SCOPES.has(scope);

    const hashChanged =
      Boolean(prev?.sha256) &&
      Boolean(entry.sha256) &&
      prev?.sha256 !== entry.sha256;
    const licenseChanged =
      Boolean(prev?.license) &&
      Boolean(entry.license) &&
      prev?.license !== entry.license;

    let reviewStatus: 'approved' | 'pending_review' | 'excluded' = eligible
      ? 'approved'
      : scope === 'needs_review'
        ? 'pending_review'
        : 'excluded';

    if (hashChanged || licenseChanged) {
      reviewStatus = 'pending_review';
      pendingReviewSourcesSet.add(entry.source_id);
      changedForReview.push(entry.source_id);

      await supabase.from('rag_source_reviews').insert({
        user_id: userId,
        track_id: trackId,
        source_id: entry.source_id,
        change_type: hashChanged && licenseChanged
          ? 'hash_and_license_changed'
          : hashChanged
            ? 'sha256_changed'
            : 'license_changed',
        previous_sha256: prev?.sha256 ?? null,
        new_sha256: entry.sha256 ?? null,
        previous_license: prev?.license ?? null,
        new_license: entry.license ?? null,
        review_status: 'pending_review',
        notes: 'Alteração detectada na sincronização incremental; bloqueado até revisão confirmada.',
      });

      const { count } = await supabase
        .from('knowledge_chunks')
        .update({ rag_ingest: false })
        .eq('user_id', userId)
        .eq('track_id', trackId)
        .eq('source_id', entry.source_id);
      chunksSoftBlocked += count ?? 0;
    }

    if (reviewStatus === 'approved') sourcesApproved += 1;
    else if (reviewStatus === 'pending_review') sourcesPendingReview += 1;

    registryUpsertRows.push({
      user_id: userId,
      track_id: trackId,
      source_id: entry.source_id,
      title: entry.title ?? entry.source_id,
      authors: entry.authors ?? [],
      publisher: entry.publisher ?? '',
      source_version: entry.source_version ?? entry.version ?? '',
      syllabus_target: entry.syllabus_target ?? '3.3.0',
      language: entry.language ?? 'en',
      license: entry.license ?? '',
      license_url: entry.license_url ?? null,
      rights_evidence_url: entry.rights_evidence_url ?? entry.license_evidence_url ?? null,
      source_url: entry.source_url ?? entry.url ?? null,
      raw_path: entry.raw_path ?? null,
      sha256: entry.sha256 ?? null,
      is_official: entry.official === true,
      rag_ingest: reviewStatus === 'approved' && eligible,
      retrieval_scope: scope,
      review_status: reviewStatus,
      record_count: chunkCountBySource.get(entry.source_id) ?? entry.page_count ?? 0,
      imported_chunk_count: reviewStatus === 'approved' && eligible ? (chunkCountBySource.get(entry.source_id) ?? 0) : 0,
      rights_notes: entry.rights_notes ?? '',
      verified_on: entry.verified_on ?? '2026-12-02',
      updated_at: nowIso,
    });
  }

  for (let i = 0; i < registryUpsertRows.length; i += 40) {
    const slice = registryUpsertRows.slice(i, i + 40);
    const { error: regUpdErr } = await supabase
      .from('rag_source_registry')
      .upsert(slice, { onConflict: 'user_id,track_id,source_id' });
    if (regUpdErr) {
      warnings.push(`Erro ao salvar lote de rag_source_registry: ${regUpdErr.message}`);
    }
  }

  // Soft-block em fontes removidas ou tornadas inelegíveis
  for (const prev of existingById.values()) {
    if (!catalogIds.has(prev.source_id) && prev.rag_ingest) {
      const { count } = await supabase
        .from('knowledge_chunks')
        .update({ rag_ingest: false })
        .eq('user_id', userId)
        .eq('track_id', trackId)
        .eq('source_id', prev.source_id);
      chunksSoftBlocked += count ?? 0;
    }
  }

  // 2. Compara hashes existentes em knowledge_chunks para inserir apenas novos/alterados
  const { data: existingChunkHashes } = await supabase
    .from('knowledge_chunks')
    .select('content_hash')
    .eq('user_id', userId)
    .eq('track_id', trackId)
    .not('source_id', 'is', null);

  const knownHashes = new Set<string>(
    (existingChunkHashes ?? []).map((r) => String(r.content_hash))
  );

  const eligibleToUpsert = candidates.filter(
    (c) => !pendingReviewSourcesSet.has(c.provenance.sourceId)
  );

  let chunksUpserted = 0;
  let chunksSkippedExisting = 0;

  const pendingRows: Array<Record<string, unknown>> = [];
  for (let idx = 0; idx < eligibleToUpsert.length; idx++) {
    const c = eligibleToUpsert[idx];
    const hash = crypto
      .createHash('sha256')
      .update(`${c.provenance.recordId}::${c.content}`, 'utf8')
      .digest('hex');

    if (knownHashes.has(hash)) {
      chunksSkippedExisting += 1;
      continue;
    }

    pendingRows.push({
      user_id: userId,
      track_id: trackId,
      source_label: c.provenance.title.slice(0, 120),
      chapter_title: c.title.slice(0, 120),
      relative_path: c.relativePath,
      chunk_index: idx,
      content: c.content,
      content_hash: hash,
      wikilinks: c.wikilinks,
      embedding: toPgVectorLiteral(c.embedding),
      source_id: c.provenance.sourceId,
      record_id: c.provenance.recordId,
      retrieval_scope: c.provenance.retrievalScope,
      rag_ingest: true,
      is_official: c.provenance.isOfficial,
      language: c.provenance.language,
      metadata: c.provenance,
    });
  }

  for (let i = 0; i < pendingRows.length; i += 40) {
    const slice = pendingRows.slice(i, i + 40);
    const { error: chunkErr } = await supabase
      .from('knowledge_chunks')
      .upsert(slice, { onConflict: 'user_id,track_id,content_hash' });
    if (chunkErr) {
      warnings.push(`Erro ao indexar chunks do pacote (lote ${i}): ${chunkErr.message}`);
    } else {
      chunksUpserted += slice.length;
    }
  }

  return {
    trackId,
    sourcesChecked: catalog.length,
    sourcesApproved,
    sourcesPendingReview,
    sourcesChangedForReview: changedForReview,
    chunksUpserted,
    chunksSkippedExisting,
    chunksSoftBlocked,
    warnings,
  };
}
