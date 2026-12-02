import fs from 'node:fs';
import path from 'node:path';

export interface BilingualLexiconEntry {
  english: string;
  portuguese_aliases: string[];
}

interface BilingualLexiconFile {
  type: string;
  official_glossary: boolean;
  entries: BilingualLexiconEntry[];
}

export interface ExpandedBilingualQuery {
  originalQuery: string;
  expandedText: string;
  addedEnglishTerms: string[];
  addedPortugueseTerms: string[];
  matchedPairs: Array<{ english: string; portuguese: string }>;
}

const ALLOWED_SHORT_ALIASES = new Set(['er', 'rnf', 'nfr', 'srs', 'erd']);
const ADVANCED_INTENT_REGEX =
  /\b(aom|agent[\s-]?oriented|petri|cpn|colou?red\s+petri|formal\s+methods?|metodos?\s+formais|z[\s-]+notation|notacao[\s-]+z|alloy|aprofundamento|escopo[\s-]+avancado|modo[\s-]+avancado)\b/i;

let cachedEntries: BilingualLexiconEntry[] | null = null;

function normalizeForMatch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function loadBilingualLexicon(): BilingualLexiconEntry[] {
  if (cachedEntries) return cachedEntries;
  const filePath = path.join(
    process.cwd(),
    'data',
    'knowledge',
    'cpre-fl-rag-package',
    'config',
    'lexico_busca_pt_en.json'
  );
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as BilingualLexiconFile;
    cachedEntries = Array.isArray(parsed.entries) ? parsed.entries : [];
    return cachedEntries;
  } catch {
    return [];
  }
}

export function expandBilingualQuery(query: string): ExpandedBilingualQuery {
  const entries = loadBilingualLexicon();
  const normQuery = normalizeForMatch(query);
  if (!normQuery || entries.length === 0) {
    return {
      originalQuery: query,
      expandedText: query,
      addedEnglishTerms: [],
      addedPortugueseTerms: [],
      matchedPairs: [],
    };
  }

  const paddedQuery = ` ${normQuery} `;
  const addedEn: string[] = [];
  const addedEnSet = new Set<string>();
  const addedPt: string[] = [];
  const addedPtSet = new Set<string>();
  const matchedPairs: Array<{ english: string; portuguese: string }> = [];

  for (const entry of entries) {
    const enTerm = (entry.english || '').trim();
    const normEn = normalizeForMatch(enTerm);
    if (!normEn) continue;

    let matchedPtAlias: string | null = null;
    for (const alias of entry.portuguese_aliases ?? []) {
      const normAlias = normalizeForMatch(alias);
      if (!normAlias) continue;
      if (normAlias.length < 3 && !ALLOWED_SHORT_ALIASES.has(normAlias)) continue;
      if (paddedQuery.includes(` ${normAlias} `)) {
        matchedPtAlias = alias;
        break;
      }
    }

    const matchedEn = normEn.length >= 3 && paddedQuery.includes(` ${normEn} `);

    if (matchedPtAlias && !paddedQuery.includes(` ${normEn} `) && !addedEnSet.has(normEn)) {
      addedEnSet.add(normEn);
      addedEn.push(enTerm);
      matchedPairs.push({ english: enTerm, portuguese: matchedPtAlias });
    } else if (matchedEn) {
      const ptCandidate = (entry.portuguese_aliases ?? []).find((a) => normalizeForMatch(a).length >= 3);
      if (ptCandidate) {
        const normPt = normalizeForMatch(ptCandidate);
        if (!paddedQuery.includes(` ${normPt} `) && !addedPtSet.has(normPt)) {
          addedPtSet.add(normPt);
          addedPt.push(ptCandidate);
          matchedPairs.push({ english: enTerm, portuguese: ptCandidate });
        }
      }
    }

    if (addedEn.length + addedPt.length >= 12) break;
  }

  const extraTerms = [...addedEn, ...addedPt];
  const expandedText =
    extraTerms.length > 0 ? `${query}\n[PT-EN]: ${extraTerms.join(', ')}` : query;

  return {
    originalQuery: query,
    expandedText,
    addedEnglishTerms: addedEn,
    addedPortugueseTerms: addedPt,
    matchedPairs,
  };
}

export function detectAdvancedScopeIntent(query: string): boolean {
  const norm = normalizeForMatch(query);
  if (!norm) return false;
  return ADVANCED_INTENT_REGEX.test(norm);
}
