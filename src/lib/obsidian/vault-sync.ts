import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadLocalKnowledgeBase } from '@/lib/ireb-knowledge';
import {
  computeMarkdownHash,
  parseMarkdownNote,
  sanitizeVaultSegment,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import type { KnowledgeDocType, KnowledgeDocument, StudyTrack } from '@/types/domain';

export const DEFAULT_OBSIDIAN_VAULT_PATH = 'C:\\Users\\filip\\Documents\\Segundo-Cerebro';

export interface VaultStatus {
  available: boolean;
  path: string;
  mode: 'local-bidirectional' | 'cloud-only';
  noteCount: number;
  error?: string;
}

export interface VaultSyncReport {
  mode: 'local-bidirectional' | 'cloud-only';
  vaultPath: string;
  importedFromObsidian: number;
  updatedFromObsidian: number;
  exportedToObsidian: number;
  skippedUnchanged: number;
  totalIndexed: number;
  syncedTracks: string[];
  warnings: string[];
}

export interface LocalVaultNoteFile {
  relativePath: string;
  absolutePath: string;
  trackId: string;
  mtimeMs: number;
  raw: string;
}

export function getObsidianVaultPath(): string {
  const configured = (process.env.OBSIDIAN_VAULT_PATH || '').trim();
  return configured || DEFAULT_OBSIDIAN_VAULT_PATH;
}

export function resolveSafeVaultPath(relativePath: string, vaultRoot = getObsidianVaultPath()): string {
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizedRel || normalizedRel.includes('..') || path.isAbsolute(normalizedRel)) {
    throw new Error(`Caminho inválido para o Vault Obsidian: ${relativePath}`);
  }
  const rootResolved = path.resolve(vaultRoot);
  const targetResolved = path.resolve(rootResolved, normalizedRel);
  const rootPrefix = rootResolved.endsWith(path.sep) ? rootResolved : `${rootResolved}${path.sep}`;
  if (targetResolved !== rootResolved && !targetResolved.startsWith(rootPrefix)) {
    throw new Error(`Acesso fora do Vault bloqueado: ${relativePath}`);
  }
  return targetResolved;
}

export function isLocalVaultAvailable(): VaultStatus {
  const configuredPath = (process.env.OBSIDIAN_VAULT_PATH || '').trim();
  const isCloudRuntime =
    process.env.VERCEL === '1' ||
    (process.env.NODE_ENV === 'production' && !configuredPath);
  if (isCloudRuntime) {
    return {
      available: false,
      path: '',
      mode: 'cloud-only',
      noteCount: 0,
    };
  }
  const vaultPath = getObsidianVaultPath();
  try {
    if (!fs.existsSync(vaultPath)) {
      fs.mkdirSync(vaultPath, { recursive: true });
    }
    fs.accessSync(vaultPath, fs.constants.R_OK | fs.constants.W_OK);
    const notes = readAllLocalVaultNotes(vaultPath);
    return {
      available: true,
      path: vaultPath,
      mode: 'local-bidirectional',
      noteCount: notes.length,
    };
  } catch (err) {
    return {
      available: false,
      path: '',
      mode: 'cloud-only',
      noteCount: 0,
      error: err instanceof Error ? err.message : 'Vault indisponível',
    };
  }
}

export function writeNoteToLocalVault(
  relativePath: string,
  contentMd: string,
  vaultRoot = getObsidianVaultPath()
): string {
  const targetPath = resolveSafeVaultPath(relativePath, vaultRoot);
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(targetPath, contentMd, 'utf8');
  return targetPath;
}

function writeIfMissing(targetPath: string, content: string) {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(targetPath)) {
    fs.writeFileSync(targetPath, content, 'utf8');
  }
}

export function ensureVaultRootInitialized(vaultRoot = getObsidianVaultPath()): string {
  if (!fs.existsSync(vaultRoot)) {
    fs.mkdirSync(vaultRoot, { recursive: true });
  }

  // Configurações do Obsidian
  writeIfMissing(
    path.join(vaultRoot, '.obsidian', 'app.json'),
    JSON.stringify(
      {
        useMarkdownLinks: false,
        newFileLocation: 'folder',
        newFileFolderPath: '00-Inbox',
        attachmentFolderPath: '90-Anexos',
        livePreview: true,
        strictLineBreaks: false,
      },
      null,
      2
    )
  );

  writeIfMissing(
    path.join(vaultRoot, '.obsidian', 'graph.json'),
    JSON.stringify(
      {
        'collapse-filter': false,
        search: '',
        showTags: true,
        showAttachments: false,
        hideUnresolved: false,
        showOrphans: true,
        'collapse-color-groups': false,
        colorGroups: [
          { query: 'path:10-Trilhas', color: { a: 1, rgb: 5200613 } },
          { query: 'path:00-Inbox', color: { a: 1, rgb: 14725408 } },
          { query: 'tag:#erro', color: { a: 1, rgb: 14764366 } },
          { query: 'tag:#conceito', color: { a: 1, rgb: 1091278 } },
          { query: 'tag:#syllabus', color: { a: 1, rgb: 8544239 } },
        ],
        showArrow: true,
      },
      null,
      2
    )
  );

  writeIfMissing(
    path.join(vaultRoot, '90-Anexos', '.gitkeep'),
    ''
  );

  writeIfMissing(
    path.join(vaultRoot, '00-Inbox', 'README.md'),
    [
      '---',
      'title: "Inbox do Segundo Cérebro"',
      'doc_type: moc',
      'tags: [inbox, cortex-studio]',
      '---',
      '',
      '# 📥 Inbox de Captura Rápida',
      '',
      'Solte aqui rascunhos, trechos de PDFs, artigos de lei ou anotações rápidas.',
      'Depois, peça no **Cortex Studio (`/cerebro`)** para destilar e organizar na trilha certa com LangGraph.',
      '',
      '## Voltar',
      '- [[00-Home-Segundo-Cerebro]]',
      '',
    ].join('\n')
  );

  // Templates
  writeIfMissing(
    path.join(vaultRoot, '20-Templates', 'Template-Conceito.md'),
    [
      '---',
      'title: "{{title}}"',
      'track_id: {{track_id}}',
      'doc_type: conceito',
      'tags: [conceito]',
      '---',
      '',
      '# {{title}}',
      '',
      '## Definição Central',
      '',
      '## Pontos-Chave para Prova',
      '- ',
      '',
      '## Pegadinhas Comuns',
      '- ',
      '',
      '## Conexões',
      '- [[]]',
      '',
    ].join('\n')
  );

  writeIfMissing(
    path.join(vaultRoot, '20-Templates', 'Template-Erro-Questao.md'),
    [
      '---',
      'title: "{{title}}"',
      'track_id: {{track_id}}',
      'doc_type: erro',
      'questao: "{{codigo}}"',
      'tags: [erro, revisao]',
      '---',
      '',
      '# {{title}}',
      '',
      '## Por que errei?',
      '',
      '## Regra / Conceito Correto',
      '',
      '## Conexões',
      '- [[]]',
      '',
    ].join('\n')
  );

  writeIfMissing(
    path.join(vaultRoot, '20-Templates', 'Template-Nova-Trilha-MOC.md'),
    [
      '---',
      'title: "MOC — {{title}}"',
      'track_id: {{track_id}}',
      'doc_type: moc',
      'tags: [moc, trilha]',
      '---',
      '',
      '# 🧭 {{title}}',
      '',
      '## Objetivo & Banca',
      '',
      '## Tópicos Principais',
      '- ',
      '',
      '## Erros Recorrentes',
      '- ',
      '',
    ].join('\n')
  );

  // Home Dashboard MOC
  writeIfMissing(
    path.join(vaultRoot, '00-Home-Segundo-Cerebro.md'),
    [
      '---',
      'title: "Home — Segundo Cérebro (Cortex Studio)"',
      'doc_type: moc',
      'tags: [home, moc, cortex-studio]',
      '---',
      '',
      '# 🧠 Segundo Cérebro — Cortex Studio',
      '',
      'Este vault é sincronizado de forma bidirecional com o **Cortex Studio** (LangChain + LangGraph RAG).',
      '',
      '## Trilhas Ativas',
      '- [[_MOC-IREB-CPRE-FL]] — Engenharia de Requisitos (IREB CPRE-FL)',
      '',
      '## Captura & Organização',
      '- [[00-Inbox/README|📥 Inbox de Captura Rápida]]',
      '',
      '## Estrutura do Vault',
      '- `00-Inbox/` — Capturas rápidas antes de destilar para uma trilha',
      '- `10-Trilhas/<slug>/` — Mundo isolado por certificação, concurso ou tecnologia (`EUs/` ou `Dominios/`, `Syllabus/`, `Conceitos/`, `Materiais/`, `Erros-e-Pegadinhas/`)',
      '- `20-Templates/` — Modelos de nota atômica, erro de questão e MOC',
      '- `90-Anexos/` — Imagens, PDFs e arquivos de apoio conectados via wikilink',
      '',
    ].join('\n')
  );

  // Seed da Trilha #1 IREB CPRE-FL (Hub-and-Spoke: Root MOC -> 7 EU Sub-MOCs -> Notas Atômicas)
  seedIrebVaultFiles(vaultRoot);

  return vaultRoot;
}

export const IREB_EU_SUBMOCS: Record<
  string,
  { slug: string; title: string; summary: string }
> = {
  'EU 1': {
    slug: '_MOC-EU1-Fundamentos',
    title: 'EU 1 — Introdução e Fundamentos da ER',
    summary: 'Definição de requisito, papel do engenheiro de requisitos, tipos de requisitos, contexto e escopo do sistema.',
  },
  'EU 2': {
    slug: '_MOC-EU2-Principios-Fundamentais',
    title: 'EU 2 — Princípios Fundamentais da ER',
    summary: 'Os 9 princípios da ER, entendimento compartilhado (explícito vs implícito) e glossário do projeto.',
  },
  'EU 3': {
    slug: '_MOC-EU3-Produtos-Modelagem',
    title: 'EU 3 — Produtos de Trabalho, Documentação e Modelagem',
    summary: 'Produtos de trabalho, abstração, linguagem natural (SOPHIST/Rupp), critérios de qualidade, diagramas UML/DFD e prototipação.',
  },
  'EU 4': {
    slug: '_MOC-EU4-Elicitacao-Conflitos',
    title: 'EU 4 — Práticas de Elicitação e Resolução de Conflitos',
    summary: 'Fontes de requisitos, stakeholders, técnicas de elicitação, Modelo de Kano e resolução de conflitos.',
  },
  'EU 5': {
    slug: '_MOC-EU5-Processo-Estrutura',
    title: 'EU 5 — Processo e Estrutura de Trabalho de ER',
    summary: 'Configuração do processo de ER, 3 facetas (tempo, propósito, público-alvo) e fatores de influência.',
  },
  'EU 6': {
    slug: '_MOC-EU6-Gerenciamento-Requisitos',
    title: 'EU 6 — Práticas de Gerenciamento de Requisitos',
    summary: 'Atributos, IDs, visões, priorização, rastreabilidade (pré e pós-ER), versionamento, baselines e mudanças.',
  },
  'EU 7': {
    slug: '_MOC-EU7-Validacao-Ferramentas',
    title: 'EU 7 — Validação, Verificação e Ferramentas de ER',
    summary: 'Os 6 princípios de validação, validação vs verificação, técnicas de revisão e ferramentas de ER.',
  },
};

export function getIrebEuSubMoc(eu: string): { slug: string; title: string; summary: string } {
  const mapped = IREB_EU_SUBMOCS[eu];
  if (mapped) return mapped;
  const safeEu = sanitizeVaultSegment(eu).toUpperCase();
  return {
    slug: `_MOC-${safeEu}`,
    title: `${eu} — Unidade Educacional`,
    summary: `Unidade ${eu} do Syllabus IREB CPRE-FL.`,
  };
}

export function seedIrebVaultFiles(vaultRoot = getObsidianVaultPath()): void {
  const trackDir = path.join(vaultRoot, '10-Trilhas', 'ireb-cpre-fl');
  fs.mkdirSync(path.join(trackDir, 'Syllabus'), { recursive: true });
  fs.mkdirSync(path.join(trackDir, 'EUs'), { recursive: true });
  fs.mkdirSync(path.join(trackDir, 'Conceitos'), { recursive: true });
  fs.mkdirSync(path.join(trackDir, 'Erros-e-Pegadinhas'), { recursive: true });

  const chunks = loadLocalKnowledgeBase();
  const byEu = new Map<string, typeof chunks>();

  for (const chunk of chunks) {
    const list = byEu.get(chunk.eu) ?? [];
    list.push(chunk);
    byEu.set(chunk.eu, list);

    const subMoc = getIrebEuSubMoc(chunk.eu);
    const fileSlug = `${sanitizeVaultSegment(chunk.id)}.md`;
    const filePath = path.join(trackDir, 'Syllabus', fileSlug);

    if (!fs.existsSync(filePath)) {
      const md = serializeMarkdownNote({
        title: `${chunk.eu} — ${chunk.title}`,
        trackId: 'ireb-cpre-fl',
        topicId: chunk.topicIds[0] ?? 'fundamentos-er',
        docType: 'syllabus',
        extraFrontmatter: { eu: chunk.eu },
        tags: ['ireb', 'syllabus', sanitizeVaultSegment(chunk.eu).toLowerCase(), ...chunk.topicIds],
        wikilinks: [subMoc.slug],
        body: [
          `# ${chunk.eu} — ${chunk.title}`,
          '',
          chunk.content,
          '',
          `> Palavras-chave oficiais: ${chunk.keywords.join(', ')}`,
        ].join('\n'),
      });
      fs.writeFileSync(filePath, md, 'utf8');
    }
  }

  const rootEuLinks: string[] = [];

  for (const [eu, euChunks] of byEu.entries()) {
    const subMoc = getIrebEuSubMoc(eu);
    const subMocPath = path.join(trackDir, 'EUs', `${subMoc.slug}.md`);
    rootEuLinks.push(
      `- [[${subMoc.slug}|${subMoc.title}]] (${euChunks.length} ${euChunks.length === 1 ? 'nota' : 'notas'})`
    );

    const noteLines = euChunks.map((c) => {
      const linkName = sanitizeVaultSegment(c.id);
      return `- [[${linkName}|${c.title}]]`;
    });

    const subMocMd = serializeMarkdownNote({
      title: `MOC — ${subMoc.title}`,
      trackId: 'ireb-cpre-fl',
      topicId: euChunks[0]?.topicIds[0] ?? 'fundamentos-er',
      docType: 'moc',
      extraFrontmatter: { eu },
      tags: ['moc', 'ireb', sanitizeVaultSegment(eu).toLowerCase()],
      wikilinks: ['_MOC-IREB-CPRE-FL'],
      body: [
        `# 📚 ${subMoc.title}`,
        '',
        subMoc.summary,
        '',
        `## Notas Atômicas desta Unidade (${euChunks.length})`,
        ...noteLines,
      ].join('\n'),
    });

    writeIfMissing(subMocPath, subMocMd);
  }

  writeIfMissing(
    path.join(trackDir, '_MOC-IREB-CPRE-FL.md'),
    [
      '---',
      'title: "MOC — IREB CPRE-FL"',
      'track_id: ireb-cpre-fl',
      'doc_type: moc',
      'tags: [moc, ireb, certificacao]',
      '---',
      '',
      '# 🎓 IREB CPRE Foundation Level (Syllabus v3.2)',
      '',
      'Mapa de Conteúdo (MOC) da trilha **IREB CPRE-FL** sincronizada com o Cortex Studio em arquitetura **Hub-and-Spoke**.',
      '',
      `## Unidades Educacionais (${chunks.length} Notas Atômicas em ${byEu.size} EUs)`,
      ...(rootEuLinks.length > 0 ? rootEuLinks : ['- Syllabus pronto para indexação.']),
      '',
      '## Voltar',
      '- [[00-Home-Segundo-Cerebro]]',
      '',
    ].join('\n')
  );
}

export function ensureTrackVaultScaffold(
  track: Pick<StudyTrack, 'id' | 'slug' | 'title' | 'category' | 'description' | 'vaultFolder'>,
  vaultRoot = getObsidianVaultPath()
): { created: boolean; mocRelativePath: string } {
  if (process.env.VERCEL === '1') {
    return {
      created: false,
      mocRelativePath: `${track.vaultFolder}/_MOC-${track.slug.toUpperCase()}.md`,
    };
  }

  ensureVaultRootInitialized(vaultRoot);

  const relFolder = track.vaultFolder || `10-Trilhas/${track.slug}`;
  const mocName = `_MOC-${sanitizeVaultSegment(track.slug).toUpperCase()}.md`;
  const mocRel = `${relFolder}/${mocName}`.replace(/\\/g, '/');

  const absFolder = resolveSafeVaultPath(relFolder, vaultRoot);
  for (const sub of ['Conceitos', 'Materiais', 'Erros-e-Pegadinhas']) {
    fs.mkdirSync(path.join(absFolder, sub), { recursive: true });
  }

  const mocAbs = resolveSafeVaultPath(mocRel, vaultRoot);
  let created = false;
  if (!fs.existsSync(mocAbs)) {
    const content = serializeMarkdownNote({
      title: `MOC — ${track.title}`,
      trackId: track.id,
      docType: 'moc',
      tags: ['moc', track.category, track.slug],
      wikilinks: ['00-Home-Segundo-Cerebro'],
      body: [
        `# 🧭 ${track.title}`,
        '',
        track.description || `Espaço estruturado do Segundo Cérebro para ${track.title}.`,
        '',
        '## Pastas desta Trilha',
        '- `Conceitos/` — Notas atômicas e definições-chave',
        '- `Materiais/` — Resumos de aulas, leis, documentações ou livros',
        '- `Erros-e-Pegadinhas/` — Erros destilados pelo LangGraph durante os estudos',
      ].join('\n'),
    });
    fs.writeFileSync(mocAbs, content, 'utf8');
    created = true;
  }

  // Adiciona link no Home MOC se ainda não existir
  const homePath = path.join(vaultRoot, '00-Home-Segundo-Cerebro.md');
  if (fs.existsSync(homePath)) {
    const homeRaw = fs.readFileSync(homePath, 'utf8');
    const linkTarget = mocName.replace(/\.md$/, '');
    if (!homeRaw.includes(`[[${linkTarget}]]`)) {
      const updated = homeRaw.replace(
        '## Trilhas Ativas\n',
        `## Trilhas Ativas\n- [[${linkTarget}]] — ${track.title} (${track.category})\n`
      );
      if (updated !== homeRaw) {
        fs.writeFileSync(homePath, updated, 'utf8');
      }
    }
  }

  return { created, mocRelativePath: mocRel };
}

function inferTrackIdFromRelativePath(relPath: string): string {
  const parts = relPath.replace(/\\/g, '/').split('/');
  if (parts[0] === '10-Trilhas' && parts[1]) {
    return parts[1];
  }
  return 'ireb-cpre-fl';
}

export function readAllLocalVaultNotes(vaultRoot = getObsidianVaultPath()): LocalVaultNoteFile[] {
  if (!fs.existsSync(vaultRoot)) return [];
  const results: LocalVaultNoteFile[] = [];

  function walk(dir: string) {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const rel = path.relative(vaultRoot, fullPath).replace(/\\/g, '/');

      if (entry.isDirectory()) {
        if (
          entry.name.startsWith('.') ||
          entry.name === '20-Templates' ||
          entry.name === '90-Anexos'
        ) {
          continue;
        }
        walk(fullPath);
        continue;
      }

      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue;
      if (rel === '00-Home-Segundo-Cerebro.md' || rel === '00-Inbox/README.md') continue;

      try {
        const stat = fs.statSync(fullPath);
        const raw = fs.readFileSync(fullPath, 'utf8');
        const parsed = parseMarkdownNote(raw, entry.name.replace(/\.md$/i, ''), rel);
        results.push({
          relativePath: rel,
          absolutePath: fullPath,
          trackId: parsed.trackId || inferTrackIdFromRelativePath(rel),
          mtimeMs: stat.mtimeMs,
          raw,
        });
      } catch {
        // ignora arquivos ilegíveis
      }
    }
  }

  walk(vaultRoot);
  return results;
}

export function buildNoteRelativePath(params: {
  trackSlug: string;
  docType: KnowledgeDocType;
  title: string;
}): string {
  const folderByType: Record<KnowledgeDocType, string> = {
    conceito: 'Conceitos',
    resumo: 'Materiais',
    lei_norma: 'Materiais',
    codigo: 'Materiais',
    erro: 'Erros-e-Pegadinhas',
    syllabus: 'Syllabus',
    moc: '',
  };
  const sub = folderByType[params.docType] ?? 'Conceitos';
  const fileName = `${sanitizeVaultSegment(params.title)}.md`;
  return sub
    ? `10-Trilhas/${sanitizeVaultSegment(params.trackSlug)}/${sub}/${fileName}`
    : `10-Trilhas/${sanitizeVaultSegment(params.trackSlug)}/${fileName}`;
}

export async function syncVaultBidirectional(
  supabase: SupabaseClient,
  userId: string,
  options: { trackId?: string } = {}
): Promise<VaultSyncReport> {
  const vaultStatus = isLocalVaultAvailable();
  const warnings: string[] = [];

  if (!vaultStatus.available) {
    const { count } = await supabase
      .from('knowledge_documents')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId);

    return {
      mode: 'cloud-only',
      vaultPath: '',
      importedFromObsidian: 0,
      updatedFromObsidian: 0,
      exportedToObsidian: 0,
      skippedUnchanged: 0,
      totalIndexed: count ?? 0,
      syncedTracks: [],
      warnings: ['Segundo Cérebro operando exclusivamente via Supabase.'],
    };
  }

  ensureVaultRootInitialized(vaultStatus.path);

  // Garante estrutura local para trilhas existentes no Supabase
  const { data: tracksData, error: tracksErr } = await supabase
    .from('study_tracks')
    .select('id, slug, title, category, description, vault_folder');

  if (tracksErr) {
    warnings.push(`Aviso ao consultar trilhas: ${tracksErr.message}`);
  }

  const validTrackIds = new Set<string>(['ireb-cpre-fl']);
  for (const row of (tracksData ?? []) as Array<{
    id: string;
    slug: string;
    title: string;
    category: StudyTrack['category'];
    description: string;
    vault_folder: string;
  }>) {
    validTrackIds.add(row.id);
    if (!options.trackId || options.trackId === 'all' || options.trackId === row.id) {
      ensureTrackVaultScaffold(
        {
          id: row.id,
          slug: row.slug,
          title: row.title,
          category: row.category,
          description: row.description,
          vaultFolder: row.vault_folder,
        },
        vaultStatus.path
      );
    }
  }

  const { data: cloudDocsRaw, error: docsErr } = await supabase
    .from('knowledge_documents')
    .select('*')
    .eq('user_id', userId);

  if (docsErr) {
    throw new Error(
      `Falha ao acessar knowledge_documents no Supabase: ${docsErr.message}`
    );
  }

  const cloudByPath = new Map<string, KnowledgeDocument>();
  for (const row of (cloudDocsRaw ?? []) as Array<Record<string, unknown>>) {
    const doc: KnowledgeDocument = {
      id: String(row.id),
      userId: String(row.user_id),
      trackId: String(row.track_id),
      topicId: row.topic_id ? String(row.topic_id) : null,
      title: String(row.title),
      relativePath: String(row.relative_path),
      docType: row.doc_type as KnowledgeDocType,
      contentMd: String(row.content_md),
      tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
      wikilinks: Array.isArray(row.wikilinks) ? row.wikilinks.map(String) : [],
      contentHash: String(row.content_hash),
      sourceOrigin: row.source_origin as KnowledgeDocument['sourceOrigin'],
      lastSyncedAt: String(row.last_synced_at),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
    cloudByPath.set(doc.relativePath, doc);
  }

  const localNotes = readAllLocalVaultNotes(vaultStatus.path);
  const localPathsSeen = new Set<string>();
  const syncedTracksSet = new Set<string>();

  let importedFromObsidian = 0;
  let updatedFromObsidian = 0;
  let exportedToObsidian = 0;
  let skippedUnchanged = 0;

  for (const localFile of localNotes) {
    localPathsSeen.add(localFile.relativePath);
    const parsed = parseMarkdownNote(
      localFile.raw,
      path.basename(localFile.relativePath, '.md'),
      localFile.relativePath
    );
    const trackId = validTrackIds.has(localFile.trackId) ? localFile.trackId : 'ireb-cpre-fl';

    if (options.trackId && options.trackId !== 'all' && trackId !== options.trackId) {
      continue;
    }
    syncedTracksSet.add(trackId);

    const existing = cloudByPath.get(localFile.relativePath);
    if (!existing) {
      const now = new Date().toISOString();
      const { error: insErr } = await supabase.from('knowledge_documents').insert({
        user_id: userId,
        track_id: trackId,
        topic_id: parsed.topicId ?? null,
        title: parsed.title,
        relative_path: localFile.relativePath,
        doc_type: parsed.docType,
        content_md: parsed.contentMd,
        tags: parsed.tags,
        wikilinks: parsed.wikilinks,
        content_hash: parsed.contentHash,
        source_origin: localFile.relativePath.includes('/Syllabus/')
          ? 'builtin_syllabus'
          : 'obsidian',
        last_synced_at: now,
        updated_at: now,
      });
      if (insErr) {
        warnings.push(`Erro ao importar ${localFile.relativePath}: ${insErr.message}`);
      } else {
        importedFromObsidian += 1;
      }
      continue;
    }

    if (existing.contentHash === parsed.contentHash) {
      skippedUnchanged += 1;
      continue;
    }

    const cloudUpdatedMs = Date.parse(existing.updatedAt) || 0;
    if (localFile.mtimeMs >= cloudUpdatedMs) {
      const now = new Date().toISOString();
      const { error: updErr } = await supabase
        .from('knowledge_documents')
        .update({
          track_id: trackId,
          topic_id: parsed.topicId ?? existing.topicId,
          title: parsed.title,
          doc_type: parsed.docType,
          content_md: parsed.contentMd,
          tags: parsed.tags,
          wikilinks: parsed.wikilinks,
          content_hash: parsed.contentHash,
          source_origin: 'obsidian',
          last_synced_at: now,
          updated_at: now,
        })
        .eq('id', existing.id);

      if (updErr) {
        warnings.push(`Erro ao atualizar ${localFile.relativePath}: ${updErr.message}`);
      } else {
        updatedFromObsidian += 1;
      }
    } else {
      writeNoteToLocalVault(localFile.relativePath, existing.contentMd, vaultStatus.path);
      exportedToObsidian += 1;
    }
  }

  // Exporta notas que existem apenas no Supabase para o disco local
  for (const [relPath, doc] of cloudByPath.entries()) {
    if (localPathsSeen.has(relPath)) continue;
    if (options.trackId && options.trackId !== 'all' && doc.trackId !== options.trackId) {
      continue;
    }
    try {
      const abs = writeNoteToLocalVault(relPath, doc.contentMd, vaultStatus.path);
      if (fs.existsSync(abs)) {
        exportedToObsidian += 1;
        syncedTracksSet.add(doc.trackId);
      }
    } catch (err) {
      warnings.push(
        `Erro ao exportar ${relPath}: ${err instanceof Error ? err.message : 'falha'}`
      );
    }
  }

  return {
    mode: 'local-bidirectional',
    vaultPath: vaultStatus.path,
    importedFromObsidian,
    updatedFromObsidian,
    exportedToObsidian,
    skippedUnchanged,
    totalIndexed: localNotes.length + exportedToObsidian,
    syncedTracks: Array.from(syncedTracksSet),
    warnings,
  };
}

export function computeDocHash(contentMd: string): string {
  return computeMarkdownHash(contentMd);
}
