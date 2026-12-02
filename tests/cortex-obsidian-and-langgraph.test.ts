import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  extractWikilinks,
  parseMarkdownNote,
  sanitizeVaultSegment,
  serializeMarkdownNote,
} from '@/lib/obsidian/markdown';
import { resolveSafeVaultPath, seedIrebVaultFiles } from '@/lib/obsidian/vault-sync';
import { runTutorGraph } from '@/lib/ai/graphs/tutor-graph';
import { runProfessorGraph } from '@/lib/ai/graphs/professor-graph';
import { runObsidianDistillerGraph } from '@/lib/ai/graphs/obsidian-distiller-graph';
import { runTrackIngestionGraph } from '@/lib/ai/graphs/track-ingestion-graph';
import { runRagOptimizerGraph } from '@/lib/ai/graphs/rag-optimizer-graph';
import { splitIntoChapters, splitIntoRagChunks } from '@/lib/ai/langchain/chunker';
import { cosineSimilarity, embedText768 } from '@/lib/ai/langchain/embeddings';
import { retrieveWithStrategy, stemPtToken } from '@/lib/ai/langchain/retriever';
import type { QuestionWithProgress, StudyTrack } from '@/types/domain';

const SAMPLE_TRACK: StudyTrack = {
  id: 'aws-saa-c03',
  userId: null,
  slug: 'aws-saa-c03',
  title: 'AWS SAA-C03',
  category: 'certificacao',
  description: 'Arquitetura Cloud na AWS.',
  accentColor: '#d97706',
  icon: 'Compass',
  vaultFolder: '10-Trilhas/aws-saa-c03',
  tutorPersona: 'Arquiteto AWS didático.',
  examRules: 'Questões situacionais.',
  isBuiltin: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SAMPLE_QUESTION: QuestionWithProgress = {
  numero: 1,
  codigo: 'AWS-001',
  trackId: 'aws-saa-c03',
  enunciado: 'Qual serviço da AWS oferece armazenamento de objetos altamente durável (EXCETO blocos)?',
  tipo: 'unica',
  quantidade_respostas: '1 resposta',
  alternativas: {
    A: 'Amazon EBS',
    B: 'Amazon S3',
    C: 'Amazon EC2',
    D: 'Amazon VPC',
  },
  resposta_correta: 'B',
  explicacao: 'O Amazon S3 é o serviço de object storage com 11 noves de durabilidade.',
  imagem: null,
  print: null,
  managedImageUrl: null,
  imageMissing: false,
  adminMinSelections: null,
  adminMaxSelections: null,
  progress: {
    attemptsCount: 1,
    correctCount: 0,
    wrongCount: 1,
    lastAttemptAt: null,
    lastSelectedAnswers: ['A'],
    lastIsCorrect: false,
    avgTimeMs: null,
    isFavorite: false,
    notesCount: 0,
    needsErrorReview: true,
    spacedRepetition: null,
    topicId: 'storage',
    topicName: 'Armazenamento & Bancos',
  },
};

describe('Cortex Studio — Obsidian Markdown & LangGraph Workflows', () => {
  const savedKeys: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ['GROQ_API_KEY', 'CEREBRAS_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY']) {
      savedKeys[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(savedKeys)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('parses and serializes Obsidian markdown notes with frontmatter, tags and wikilinks', () => {
    const md = serializeMarkdownNote({
      title: 'Amazon S3 vs EBS',
      trackId: 'aws-saa-c03',
      topicId: 'storage',
      docType: 'conceito',
      tags: ['aws', 'storage'],
      wikilinks: ['_MOC-AWS-SAA-C03', 'IAM Policies'],
      body: 'O [[Amazon S3]] armazena objetos enquanto o [[Amazon EBS]] fornece volumes em bloco. #cloud',
    });

    const parsed = parseMarkdownNote(md, 'Fallback');
    expect(parsed.title).toBe('Amazon S3 vs EBS');
    expect(parsed.trackId).toBe('aws-saa-c03');
    expect(parsed.docType).toBe('conceito');
    expect(parsed.tags).toEqual(expect.arrayContaining(['aws', 'storage', 'cloud']));
    expect(parsed.wikilinks).toEqual(
      expect.arrayContaining(['Amazon S3', 'Amazon EBS', '_MOC-AWS-SAA-C03', 'IAM Policies'])
    );
    expect(extractWikilinks('Veja [[Nota A|Alias]] e [[Nota B#Secao]].')).toEqual([
      'Nota A',
      'Nota B',
    ]);
  });

  it('sanitizes filenames and blocks path traversal outside the Obsidian vault', () => {
    expect(sanitizeVaultSegment('Conceito: Ação / Teste?')).toBe('Conceito-Acao-Teste');

    const root = path.resolve('C:\\Users\\filip\\Documents\\Segundo-Cerebro');
    const safe = resolveSafeVaultPath('10-Trilhas/aws-saa-c03/Conceitos/S3.md', root);
    expect(safe.startsWith(root)).toBe(true);

    expect(() => resolveSafeVaultPath('../../Windows/System32/evil.md', root)).toThrow();
    expect(() => resolveSafeVaultPath('C:\\Windows\\evil.md', root)).toThrow();
  });

  it('executes tutor_graph end-to-end in deterministic mode with ordered trace', async () => {
    const res = await runTutorGraph({
      question: SAMPLE_QUESTION,
      track: SAMPLE_TRACK,
      supabase: null,
      userId: null,
    });

    expect(res.provider).toBe('tutor-estruturado-local');
    expect(res.conceptSummary).toContain('Amazon S3');
    expect(res.memoryTip).toContain('EXCETO');
    expect(res.trace.map((t) => t.node)).toEqual([
      'diagnose_question',
      'retrieve_second_brain',
      'draft_explanation',
      'audit_fidelity',
      'compose_a2ui_surface',
    ]);
  });

  it('executes professor_graph with MemorySaver without serialization errors', async () => {
    const res = await runProfessorGraph({
      question: SAMPLE_QUESTION,
      track: SAMPLE_TRACK,
      action: 'hint',
      hintLevel: 1,
      alreadySubmitted: false,
      supabase: null,
      userId: 'test-user',
    });

    expect(res.usedFallback).toBe(true);
    expect(res.reply.length).toBeGreaterThan(20);
    expect(res.trace.map((t) => t.node)).toEqual([
      'classify_intent',
      'retrieve_second_brain',
      'compose_reply',
      'anti_leak_guard',
    ]);
  });

  it('executes obsidian_distiller_graph in preview mode generating frontmatter and wikilinks', async () => {
    const res = await runObsidianDistillerGraph({
      track: SAMPLE_TRACK,
      mode: 'from_question_error',
      question: SAMPLE_QUESTION,
      persistToStorage: false,
      supabase: null,
      userId: null,
    });

    expect(res.writtenToLocalVault).toBe(false);
    expect(res.relativePath).toContain('10-Trilhas/aws-saa-c03/Erros-e-Pegadinhas/');
    expect(res.contentMd).toContain('doc_type: erro');
    expect(res.contentMd).toContain('[[_MOC-AWS-SAA-C03]]');
    expect(res.trace.map((t) => t.node)).toEqual([
      'discover_wikilinks',
      'synthesize_note',
      'persist_and_sync',
    ]);
  });

  it('executes track_ingestion_graph decomposing raw material into topics and atomic notes', async () => {
    const rawMaterial = [
      '# Modulo 1: Amazon S3 e Armazenamento de Objetos',
      'O Amazon S3 oferece 11 noves de durabilidade e classes de armazenamento como Standard, Intelligent-Tiering e Glacier.',
      '',
      '# Modulo 2: IAM e Controle de Acesso',
      'O AWS IAM gerencia usuarios, grupos, roles temporarias e politicas baseadas em identidade ou recurso com principio do menor privilegio.',
    ].join('\n');

    const res = await runTrackIngestionGraph({
      track: SAMPLE_TRACK,
      rawMaterial,
      sourceLabel: 'guia-aws.md',
      persistToStorage: false,
      supabase: null,
      userId: null,
    });

    expect(res.topicsCreated.length).toBeGreaterThanOrEqual(2);
    expect(res.notesCreated).toBeGreaterThanOrEqual(2);
    expect(res.notes[0].wikilinks).toContain('_MOC-AWS-SAA-C03');
    expect(res.trace.map((t) => t.node)).toEqual([
      'chunk_source_material',
      'extract_curriculum_and_topics',
      'decompose_atomic_notes',
      'persist_track_brain',
    ]);
  });

  it('splits large material into overlapping chunks and chapter blocks with 768d embeddings', async () => {
    const longChapter1 = Array.from(
      { length: 24 },
      (_, idx) =>
        `Parágrafo ${idx + 1} sobre requisitos funcionais, critérios de aceitação e rastreabilidade no projeto.`
    ).join(' ');
    const longChapter2 = Array.from(
      { length: 20 },
      (_, idx) =>
        `Seção ${idx + 1} sobre validação com stakeholders, prototipação e inspeção de especificações.`
    ).join(' ');
    const source = `# Capítulo 1: Requisitos\n${longChapter1}\n\n# Capítulo 2: Validação\n${longChapter2}`;

    const chunks = splitIntoRagChunks(source, { chunkSize: 1000, chunkOverlap: 150 });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].content.length).toBeLessThanOrEqual(1020);
    expect(chunks[0].chapterTitle).toContain('Capítulo 1');

    const chapters = splitIntoChapters(source, { maxChapterChars: 1400 });
    expect(chapters.length).toBeGreaterThanOrEqual(2);

    const embA = await embedText768('requisitos funcionais e critérios de aceitação', {
      preferRemote: false,
    });
    const embB = await embedText768('critérios de aceitação e requisitos funcionais', {
      preferRemote: false,
    });
    const embC = await embedText768('computação quântica e astrofísica estelar', {
      preferRemote: false,
    });

    expect(embA.vector).toHaveLength(768);
    expect(cosineSimilarity(embA.vector, embB.vector)).toBeGreaterThan(
      cosineSimilarity(embA.vector, embC.vector)
    );
  });

  it('executes rag_optimizer_graph evaluating 6 strategies and producing BI report without DB', async () => {
    const res = await runRagOptimizerGraph({
      track: SAMPLE_TRACK,
      questionsPool: [SAMPLE_QUESTION],
      sampleSize: 2,
      autoApply: false,
      supabase: null,
      userId: null,
    });

    expect(res.trace.map((t) => t.node)).toEqual([
      'index_and_prepare_corpus',
      'build_golden_dataset',
      'run_strategy_benchmark',
      'select_winner_and_apply',
      'compose_bi_report',
    ]);
    expect(res.run.candidatesMetrics).toHaveLength(6);
    expect(res.run.candidatesMetrics.some((c) => c.strategy === 'hybrid_rerank_pro')).toBe(true);
    expect(res.run.executiveReport.headline.length).toBeGreaterThan(10);
    expect(res.run.executiveReport.winnerRationale.length).toBeGreaterThan(15);
    expect(res.activeRagConfig.strategy).toBe(res.run.winnerStrategy);
  });

  it('retrieves deduplicated clean syllabus sections with hybrid_rerank_pro and PT stemming', async () => {
    expect(stemPtToken('validacao')).toBe(stemPtToken('validacoes'));
    expect(stemPtToken('atividades')).toBe(stemPtToken('atividade'));

    const res = await retrieveWithStrategy({
      trackId: 'ireb-cpre-fl',
      query: 'No diagrama de atividades UML, qual a função dos nós Fork e Join?',
      strategy: 'hybrid_rerank_pro',
      topK: 3,
      allowRemoteHyde: false,
      allowRemoteEmbeddings: false,
      supabase: null,
      userId: null,
    });

    expect(res.docs.length).toBeGreaterThanOrEqual(2);
    expect(res.docs[0].metadata.title).toContain('Diagrama de Atividades UML');
    expect(res.docs[0].pageContent.startsWith('---')).toBe(false);
    const titles = res.docs.map((d) => String(d.metadata.title));
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('serializes and parses extraFrontmatter cleanly without altering existing fields', () => {
    const md = serializeMarkdownNote({
      title: 'Diagrama de Atividades',
      trackId: 'ireb-cpre-fl',
      topicId: 'modelagem-prototipacao',
      docType: 'syllabus',
      extraFrontmatter: { eu: 'EU 3', dominio: 'Modelagem' },
      tags: ['ireb', 'eu-3'],
      wikilinks: ['_MOC-EU3-Produtos-Modelagem'],
      body: 'Fork e Join sincronizam fluxos paralelos.',
    });

    expect(md).toContain('eu: "EU 3"');
    expect(md).toContain('dominio: "Modelagem"');
    const parsed = parseMarkdownNote(md, 'Fallback');
    expect(parsed.frontmatter.eu).toBe('EU 3');
    expect(parsed.frontmatter.dominio).toBe('Modelagem');
    expect(parsed.docType).toBe('syllabus');
    expect(parsed.wikilinks).toContain('_MOC-EU3-Produtos-Modelagem');
  });

  it('seeds IREB vault in 3-tier Hub-and-Spoke hierarchy (Root MOC -> 7 EU Sub-MOCs -> 24 atomic notes)', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cortex-vault-test-'));
    try {
      seedIrebVaultFiles(tmpRoot);
      const trackDir = path.join(tmpRoot, '10-Trilhas', 'ireb-cpre-fl');

      const rootMoc = fs.readFileSync(path.join(trackDir, '_MOC-IREB-CPRE-FL.md'), 'utf8');
      expect(rootMoc).toContain('24 Notas Atômicas em 7 EUs');
      expect(rootMoc).toContain('[[_MOC-EU3-Produtos-Modelagem|EU 3');

      const euFiles = fs.readdirSync(path.join(trackDir, 'EUs')).filter((f) => f.endsWith('.md'));
      expect(euFiles).toHaveLength(7);
      for (const euFile of euFiles) {
        const rawEu = fs.readFileSync(path.join(trackDir, 'EUs', euFile), 'utf8');
        const parsedEu = parseMarkdownNote(rawEu, euFile);
        expect(parsedEu.docType).toBe('moc');
        expect(parsedEu.wikilinks).toContain('_MOC-IREB-CPRE-FL');
      }

      const syllabusFiles = fs
        .readdirSync(path.join(trackDir, 'Syllabus'))
        .filter((f) => f.endsWith('.md'));
      expect(syllabusFiles).toHaveLength(24);
      const sampleRaw = fs.readFileSync(
        path.join(trackDir, 'Syllabus', 'eu3-diagrama-atividades.md'),
        'utf8'
      );
      const parsedSample = parseMarkdownNote(sampleRaw, 'eu3-diagrama-atividades');
      expect(parsedSample.frontmatter.eu).toBe('EU 3');
      expect(parsedSample.wikilinks).toContain('_MOC-EU3-Produtos-Modelagem');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
