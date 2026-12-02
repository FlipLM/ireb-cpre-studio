import crypto from 'node:crypto';

export const EMBEDDING_DIM = 768;

const embeddingMemoryCache = new Map<string, { vector: number[]; provider: 'gemini' | 'local-hash-768' }>();

function fnv1a32(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeL2(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 1e-12) return vec;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function stemPtTokenSimple(token: string): string {
  if (token.length <= 4) return token;
  const suffixes = [
    'amentos', 'imentos', 'abilidade', 'ibilidades', 'acoes', 'icoes',
    'amento', 'imento', 'adora', 'adores', 'encia', 'encias', 'mente',
    'acao', 'icao', 'coes', 'sao', 'soes', 'dade', 'dades', 'ando',
    'endo', 'indo', 'aram', 'eram', 'iram', 'veis', 'vel', 'ario',
    'aria', 'icos', 'icas', 'ico', 'ica', 'ivos', 'ivas', 'ivo',
    'iva', 'oes', 'aes', 'ais', 'eis', 'es', 'os', 'as', 's',
  ];
  for (const suf of suffixes) {
    if (token.length - suf.length >= 4 && token.endsWith(suf)) {
      return token.slice(0, token.length - suf.length);
    }
  }
  return token;
}

/**
 * Embedding determinístico local de 768 dimensões usando palavras + radicais PT + bigramas + trigramas.
 * Garante busca semântica robusta mesmo offline ou sem cota Gemini.
 */
export function buildLocalHashEmbedding768(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIM).fill(0);
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();

  if (!clean) return vec;
  const tokens = clean.split(/\s+/).filter((t) => t.length >= 2);

  for (let tIdx = 0; tIdx < tokens.length; tIdx++) {
    const token = tokens[tIdx];
    const stem = stemPtTokenSimple(token);

    // Palavra inteira tem peso maior
    const idx1 = fnv1a32(token, 2166136261) % EMBEDDING_DIM;
    const sign1 = (fnv1a32(token, 16777619) & 1) === 0 ? 1 : -1;
    vec[idx1] += 2.2 * sign1;

    // Radical PT aproxima flexões (validação/validar, atividade/atividades)
    if (stem !== token) {
      const idxStem = fnv1a32(`stem:${stem}`, 2166136261) % EMBEDDING_DIM;
      const signStem = (fnv1a32(stem, 16777619) & 1) === 0 ? 1 : -1;
      vec[idxStem] += 1.6 * signStem;
    }

    // Bigrama consecutivo captura expressões compostas (diagrama+atividade, rastreabilidade+direta)
    if (tIdx + 1 < tokens.length) {
      const bi = `${stem}_${stemPtTokenSimple(tokens[tIdx + 1])}`;
      const idxBi = fnv1a32(bi, 1315423911) % EMBEDDING_DIM;
      const signBi = (fnv1a32(bi, 2654435761) & 1) === 0 ? 1 : -1;
      vec[idxBi] += 1.45 * signBi;
    }

    // Trigramas de caracteres capturam morfologia e radicais próximos
    const padded = `_${token}_`;
    for (let i = 0; i <= padded.length - 3; i++) {
      const tri = padded.slice(i, i + 3);
      const idx = fnv1a32(tri, 97) % EMBEDDING_DIM;
      const sign = (fnv1a32(tri, 31) & 1) === 0 ? 1 : -1;
      vec[idx] += 0.55 * sign;
    }
  }

  return normalizeL2(vec);
}

async function tryGeminiEmbedding768(text: string): Promise<number[] | null> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;

  const trimmed = text.trim().slice(0, 6000);
  if (!trimmed) return null;

  const candidates = ['text-embedding-004', 'gemini-embedding-001'];
  for (const model of candidates) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: `models/${model}`,
            content: { parts: [{ text: trimmed }] },
            outputDimensionality: EMBEDDING_DIM,
          }),
          signal: AbortSignal.timeout(6000),
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { embedding?: { values?: number[] } };
      const values = json.embedding?.values;
      if (Array.isArray(values) && values.length === EMBEDDING_DIM) {
        return normalizeL2(values);
      }
    } catch {
      // tenta próximo modelo ou cai para local-hash-768
    }
  }
  return null;
}

export async function embedText768(
  text: string,
  options: { preferRemote?: boolean } = {}
): Promise<{ vector: number[]; provider: 'gemini' | 'local-hash-768' }> {
  const key = crypto.createHash('sha256').update(text.slice(0, 6000)).digest('hex');
  const cached = embeddingMemoryCache.get(key);
  if (cached) return cached;

  if (options.preferRemote !== false && (process.env.GEMINI_API_KEY || '').trim()) {
    const remoteVec = await tryGeminiEmbedding768(text);
    if (remoteVec) {
      const result = { vector: remoteVec, provider: 'gemini' as const };
      embeddingMemoryCache.set(key, result);
      return result;
    }
  }

  const localResult = {
    vector: buildLocalHashEmbedding768(text),
    provider: 'local-hash-768' as const,
  };
  embeddingMemoryCache.set(key, localResult);
  return localResult;
}

export async function embedTextsBatch(
  texts: string[],
  options: { concurrency?: number; preferRemote?: boolean } = {}
): Promise<Array<{ vector: number[]; provider: 'gemini' | 'local-hash-768' }>> {
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 4));
  const results: Array<{ vector: number[]; provider: 'gemini' | 'local-hash-768' }> = new Array(
    texts.length
  );

  let cursor = 0;
  async function worker() {
    while (cursor < texts.length) {
      const idx = cursor++;
      results[idx] = await embedText768(texts[idx], {
        preferRemote: options.preferRemote,
      });
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, texts.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom <= 1e-12 ? 0 : dot / denom;
}

export function toPgVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n : 0)).join(',')}]`;
}

export function parsePgVector(raw: unknown): number[] | null {
  if (Array.isArray(raw)) {
    return raw.map((n) => Number(n));
  }
  if (typeof raw === 'string' && raw.startsWith('[') && raw.endsWith(']')) {
    return raw
      .slice(1, -1)
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
  }
  return null;
}
