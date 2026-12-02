import crypto from 'node:crypto';
import type { KnowledgeDocType } from '@/types/domain';

export interface ParsedMarkdownNote {
  title: string;
  trackId?: string;
  topicId?: string;
  docType: KnowledgeDocType;
  tags: string[];
  wikilinks: string[];
  questao?: string;
  body: string;
  contentMd: string;
  contentHash: string;
  frontmatter: Record<string, string | string[]>;
}

const VALID_DOC_TYPES = new Set<KnowledgeDocType>([
  'conceito',
  'resumo',
  'erro',
  'syllabus',
  'lei_norma',
  'codigo',
  'moc',
]);

export function normalizeDocType(value?: string): KnowledgeDocType {
  const v = (value ?? '').trim().toLowerCase() as KnowledgeDocType;
  return VALID_DOC_TYPES.has(v) ? v : 'conceito';
}

export function computeMarkdownHash(content: string): string {
  return crypto
    .createHash('sha256')
    .update(content.replace(/\r\n/g, '\n').trim(), 'utf8')
    .digest('hex');
}

export function sanitizeVaultSegment(name: string): string {
  const cleaned = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 80);
  return cleaned || 'nota';
}

export function extractWikilinks(markdown: string): string[] {
  const found = new Set<string>();
  const regex = /\[\[([^\]|#\n]+)(?:[#|][^\]\n]+)?\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const target = match[1].trim();
    if (target) found.add(target);
  }
  return Array.from(found);
}

export function extractInlineHashtags(markdown: string): string[] {
  const withoutCode = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const found = new Set<string>();
  const regex = /(?:^|[\s(])#([a-zA-ZÀ-ÿ0-9_-]{2,40})/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(withoutCode)) !== null) {
    found.add(match[1].toLowerCase());
  }
  return Array.from(found);
}

function parseFrontmatterBlock(raw: string): {
  frontmatter: Record<string, string | string[]>;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { frontmatter: {}, body: normalized };
  }

  const yamlText = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5).replace(/^\n+/, '');
  const frontmatter: Record<string, string | string[]> = {};

  let currentArrayKey: string | null = null;
  for (const line of yamlText.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (currentArrayKey && trimmed.startsWith('- ')) {
      const existing = frontmatter[currentArrayKey];
      const item = trimmed.slice(2).trim().replace(/^['"]|['"]$/g, '');
      if (Array.isArray(existing)) {
        if (item) existing.push(item);
      } else {
        frontmatter[currentArrayKey] = item ? [item] : [];
      }
      continue;
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    const rawVal = line.slice(colonIdx + 1).trim();
    currentArrayKey = null;

    if (!rawVal) {
      frontmatter[key] = [];
      currentArrayKey = key;
      continue;
    }

    if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
      const items = rawVal
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
      frontmatter[key] = items;
    } else {
      frontmatter[key] = rawVal.replace(/^['"]|['"]$/g, '');
    }
  }

  return { frontmatter, body };
}

export function parseMarkdownNote(
  raw: string,
  fallbackTitle: string,
  relativePath?: string
): ParsedMarkdownNote {
  const normalized = raw.replace(/\r\n/g, '\n');
  const { frontmatter, body } = parseFrontmatterBlock(normalized);

  const headingMatch = body.match(/^#\s+(.+)$/m);
  const fmTitle = typeof frontmatter.title === 'string' ? frontmatter.title : '';
  const title = (fmTitle || headingMatch?.[1] || fallbackTitle).trim();

  const rawType =
    (typeof frontmatter.doc_type === 'string' && frontmatter.doc_type) ||
    (typeof frontmatter.tipo === 'string' && frontmatter.tipo) ||
    (relativePath?.includes('Erros') ? 'erro' : '') ||
    (relativePath?.includes('Syllabus') ? 'syllabus' : '') ||
    (relativePath?.includes('_MOC') ? 'moc' : '');

  const docType = normalizeDocType(rawType);

  const fmTrack =
    typeof frontmatter.track === 'string'
      ? frontmatter.track
      : typeof frontmatter.track_id === 'string'
        ? frontmatter.track_id
        : undefined;

  const fmTopic =
    typeof frontmatter.topic === 'string'
      ? frontmatter.topic
      : typeof frontmatter.topic_id === 'string'
        ? frontmatter.topic_id
        : undefined;

  const fmTags = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.map((t) => t.toLowerCase())
    : typeof frontmatter.tags === 'string'
      ? frontmatter.tags
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      : [];

  const inlineTags = extractInlineHashtags(body);
  const tags = Array.from(new Set([...fmTags, ...inlineTags]));
  const wikilinks = extractWikilinks(body);
  const questao = typeof frontmatter.questao === 'string' ? frontmatter.questao : undefined;

  return {
    title,
    trackId: fmTrack || undefined,
    topicId: fmTopic || undefined,
    docType,
    tags,
    wikilinks,
    questao,
    body,
    contentMd: normalized,
    contentHash: computeMarkdownHash(normalized),
    frontmatter,
  };
}

export function serializeMarkdownNote(params: {
  title: string;
  trackId: string;
  topicId?: string | null;
  docType: KnowledgeDocType;
  tags?: string[];
  wikilinks?: string[];
  questao?: string | null;
  extraFrontmatter?: Record<string, string | null | undefined>;
  body: string;
}): string {
  const cleanTags = Array.from(
    new Set((params.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean))
  );
  const fmLines = [
    '---',
    `title: "${params.title.replace(/"/g, '\\"')}"`,
    `track_id: ${params.trackId}`,
  ];
  if (params.topicId) fmLines.push(`topic_id: ${params.topicId}`);
  fmLines.push(`doc_type: ${params.docType}`);
  if (params.questao) fmLines.push(`questao: ${params.questao}`);
  if (params.extraFrontmatter) {
    for (const [rawKey, rawValue] of Object.entries(params.extraFrontmatter)) {
      const key = rawKey.trim();
      const val = typeof rawValue === 'string' ? rawValue.trim() : '';
      if (!key || !val) continue;
      fmLines.push(`${key}: "${val.replace(/"/g, '\\"')}"`);
    }
  }
  fmLines.push(`tags: [${cleanTags.join(', ')}]`);
  fmLines.push(`updated_at: ${new Date().toISOString()}`);
  fmLines.push('---', '');

  let finalBody = params.body.replace(/\r\n/g, '\n').trim();
  if (!/^#\s+/m.test(finalBody)) {
    finalBody = `# ${params.title}\n\n${finalBody}`;
  }

  const existingLinks = new Set(extractWikilinks(finalBody).map((l) => l.toLowerCase()));
  const extraLinks = (params.wikilinks ?? [])
    .map((l) => l.trim())
    .filter((l) => l && !existingLinks.has(l.toLowerCase()));

  if (extraLinks.length > 0) {
    finalBody += `\n\n## Conexões (Segundo Cérebro)\n${extraLinks.map((l) => `- [[${l}]]`).join('\n')}`;
  }

  return `${fmLines.join('\n')}${finalBody}\n`;
}
