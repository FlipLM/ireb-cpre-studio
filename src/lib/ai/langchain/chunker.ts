import crypto from 'node:crypto';
import { extractWikilinks } from '@/lib/obsidian/markdown';

export interface RagChunkItem {
  chunkIndex: number;
  chapterTitle: string;
  content: string;
  contentHash: string;
  wikilinks: string[];
}

export interface ChapterBlock {
  chapterIndex: number;
  chapterTitle: string;
  chapterText: string;
}

function hashChunk(text: string, chapterTitle: string): string {
  return crypto
    .createHash('sha256')
    .update(`${chapterTitle}::${text.replace(/\s+/g, ' ').trim()}`, 'utf8')
    .digest('hex');
}

function splitLongBlockRecursively(
  block: string,
  chunkSize: number,
  chunkOverlap: number
): string[] {
  const clean = block.trim();
  if (!clean) return [];
  if (clean.length <= chunkSize) return [clean];

  const paragraphs = clean.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  const pieces: string[] = [];

  if (paragraphs.length > 1) {
    let buffer = '';
    for (const p of paragraphs) {
      if (p.length > chunkSize) {
        if (buffer) {
          pieces.push(buffer);
          buffer = '';
        }
        pieces.push(...splitLongBlockRecursively(p, chunkSize, chunkOverlap));
        continue;
      }
      if ((buffer + '\n\n' + p).length > chunkSize && buffer) {
        pieces.push(buffer);
        const tail = buffer.slice(-Math.min(chunkOverlap, buffer.length));
        buffer = `${tail}\n\n${p}`.trim();
      } else {
        buffer = buffer ? `${buffer}\n\n${p}` : p;
      }
    }
    if (buffer) pieces.push(buffer);
    return pieces;
  }

  // Fallback por sentenças / janelas com overlap
  const step = Math.max(200, chunkSize - chunkOverlap);
  for (let start = 0; start < clean.length; start += step) {
    const slice = clean.slice(start, start + chunkSize).trim();
    if (slice.length >= 30 || start === 0) {
      pieces.push(slice);
    }
    if (start + chunkSize >= clean.length) break;
  }
  return pieces;
}

/**
 * Camada 1: Quebra 100% do conteúdo sem teto artificial em chunks granulares (~1000 chars, overlap 150)
 * preservando o título do capítulo/seção onde cada trecho aparece.
 */
export function splitIntoRagChunks(
  rawText: string,
  options: { chunkSize?: number; chunkOverlap?: number; defaultChapterTitle?: string } = {}
): RagChunkItem[] {
  const chunkSize = Math.max(400, Math.min(2400, options.chunkSize ?? 1000));
  const chunkOverlap = Math.max(0, Math.min(400, options.chunkOverlap ?? 150));
  const defaultTitle = options.defaultChapterTitle ?? 'Base Geral';

  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];

  // Divide por headings (#, ##, ###) preservando contexto de capítulo
  const sections = normalized
    .split(/\n(?=#{1,3}\s+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: RagChunkItem[] = [];
  const seenHashes = new Set<string>();
  let chunkIndex = 0;

  for (const sec of sections) {
    const headingMatch = sec.match(/^#{1,3}\s+(.+)$/m);
    const chapterTitle = (headingMatch?.[1] ?? defaultTitle).replace(/[*_`]/g, '').trim().slice(0, 120);
    const subChunks = splitLongBlockRecursively(sec, chunkSize, chunkOverlap);

    for (const content of subChunks) {
      const contentHash = hashChunk(content, chapterTitle);
      if (seenHashes.has(contentHash)) continue;
      seenHashes.add(contentHash);

      chunks.push({
        chunkIndex: chunkIndex++,
        chapterTitle,
        content,
        contentHash,
        wikilinks: extractWikilinks(content),
      });
    }
  }

  return chunks;
}

/**
 * Camada 2 (Fila): Agrupa o material em capítulos/blocos de ~5000 chars para destilação gradual no Obsidian.
 */
export function splitIntoChapters(
  rawText: string,
  options: { maxChapterChars?: number; fallbackTitle?: string } = {}
): ChapterBlock[] {
  const maxChars = Math.max(2000, Math.min(10000, options.maxChapterChars ?? 5500));
  const fallbackTitle = options.fallbackTitle ?? 'Capítulo';
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];

  const headingSections = normalized
    .split(/\n(?=#{1,2}\s+)/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40);

  const blocks =
    headingSections.length >= 2
      ? headingSections
      : splitLongBlockRecursively(normalized, maxChars, 200);

  const chapters: ChapterBlock[] = [];
  let idx = 0;

  for (const block of blocks) {
    const headingMatch = block.match(/^#{1,2}\s+(.+)$/m);
    const firstLine = block.split('\n')[0]?.replace(/^#+\s*/, '').trim() ?? '';
    const baseTitle = (headingMatch?.[1] || firstLine || `${fallbackTitle} ${idx + 1}`)
      .replace(/[*_`]/g, '')
      .slice(0, 80);

    if (block.length <= maxChars) {
      chapters.push({
        chapterIndex: idx++,
        chapterTitle: baseTitle,
        chapterText: block,
      });
    } else {
      const subParts = splitLongBlockRecursively(block, maxChars, 250);
      subParts.forEach((part, pIdx) => {
        chapters.push({
          chapterIndex: idx++,
          chapterTitle: subParts.length > 1 ? `${baseTitle} (Parte ${pIdx + 1})` : baseTitle,
          chapterText: part,
        });
      });
    }
  }

  return chapters;
}
