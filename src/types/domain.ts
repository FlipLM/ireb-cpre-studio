import type { A2UIMessage } from '@/lib/a2ui/catalog';

export type QuestionType = 'unica' | 'multipla';

/**
 * Camada 1 — Estrutura fiel ao arquivo questoes.json original.
 * Nenhum campo é renomeado ou descartado.
 */
export interface RawQuestion {
  numero: number;
  codigo: string;
  enunciado: string;
  tipo: QuestionType;
  quantidade_respostas: string;
  alternativas: Record<string, string>;
  resposta_correta: string | string[];
  explicacao: string;
  imagem: string | null;
  print: string | null;
}

export interface SourceQuestion extends RawQuestion {
  /** Identificador da trilha de estudos (padrão: 'ireb-cpre-fl') */
  trackId?: string;
  /** Origem da questão quando cadastrada/gerada dinamicamente */
  sourceOrigin?: 'builtin' | 'manual' | 'import_json' | 'ai_generated' | 'obsidian';
  /** Tópico associado na trilha */
  topicId?: string | null;
  /** Caminho web gerenciado pela plataforma (ex.: /media/questoes/ID-045.png) ou null se ausente */
  managedImageUrl: string | null;
  /** Indica se a questão referencia uma imagem no campo `imagem` mas o arquivo ainda não foi associado/encontrado */
  imageMissing: boolean;
  /** Sobrescrita administrativa opcional de seleção mínima/máxima */
  adminMinSelections: number | null;
  adminMaxSelections: number | null;
}

export interface ImportIssue {
  severity: 'error' | 'warning' | 'info';
  code: string;
  questionNumero?: number;
  questionCodigo?: string;
  message: string;
}

export interface ImportValidationReport {
  valid: boolean;
  importedAt: string;
  sourceFilename: string;
  contentHash: string;
  totalInFile: number;
  importedCount: number;
  updatedCount: number;
  skippedCount: number;
  unicaCount: number;
  multiplaCount: number;
  withImageCount: number;
  missingImageCount: number;
  duplicateCodes: string[];
  duplicateNumbers: number[];
  issues: ImportIssue[];
}

export interface SourceImportLog {
  id: number;
  importedAt: string;
  sourceFilename: string;
  contentHash: string;
  totalQuestions: number;
  report: ImportValidationReport;
}

/**
 * Camada 2 — Dados de aprendizagem e enriquecimento.
 */
export interface Topic {
  id: string;
  trackId?: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
}

export interface AttemptRecord {
  id: number;
  questionCodigo: string;
  mode: 'study' | 'exam' | 'review';
  examSessionId: string | null;
  selectedAnswers: string[];
  isCorrect: boolean;
  timeSpentMs: number;
  createdAt: string;
}

export interface NoteRecord {
  id: number;
  questionCodigo: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export type DifficultyRating = 1 | 2 | 3 | 4 | 5; // 1=Muito fácil .. 5=Muito difícil

export interface SpacedRepetitionRecord {
  questionCodigo: string;
  difficulty: DifficultyRating;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  consecutiveCorrect: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
}

export interface AIExplanationRecord {
  id: number;
  questionCodigo: string;
  provider: string;
  conceptSummary: string;
  distractorsAnalysis: string;
  memoryTip: string;
  practicalExample: string;
  createdAt: string;
}

export interface QuestionProgressSummary {
  attemptsCount: number;
  correctCount: number;
  wrongCount: number;
  lastAttemptAt: string | null;
  lastSelectedAnswers: string[] | null;
  lastIsCorrect: boolean | null;
  avgTimeMs: number | null;
  isFavorite: boolean;
  notesCount: number;
  needsErrorReview: boolean;
  spacedRepetition: SpacedRepetitionRecord | null;
  topicId: string | null;
  topicName: string | null;
}

export interface QuestionWithProgress extends SourceQuestion {
  progress: QuestionProgressSummary;
}

export interface ExamConfig {
  trackId?: string;
  title?: string;
  questionCount: number;
  durationMinutes: number | null; // null = sem limite
  selectionMode: 'random' | 'sequential';
  includeUnica: boolean;
  includeMultipla: boolean;
  reuseAnswered: boolean;
  onlyFavorites?: boolean;
  topicIds?: string[];
}

export interface ExamSessionItem {
  id: number;
  examSessionId: string;
  position: number;
  questionCodigo: string;
  selectedAnswers: string[];
  markedForReview: boolean;
  isCorrect: boolean | null;
  timeSpentMs: number;
}

export interface ExamSession {
  id: string;
  title: string;
  status: 'in_progress' | 'completed' | 'abandoned';
  config: ExamConfig;
  totalQuestions: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  scorePercent: number;
  durationSeconds: number;
  startedAt: string;
  finishedAt: string | null;
  currentIndex: number;
}

export interface ExamSessionDetail extends ExamSession {
  items: (ExamSessionItem & { question: SourceQuestion })[];
}

export type MasteryLevel =
  | 'nao_estudado'
  | 'conhecimento_inicial'
  | 'em_desenvolvimento'
  | 'bom_dominio'
  | 'dominio_consistente';

export interface TopicPerformance {
  topicId: string;
  topicName: string;
  totalQuestionsInTopic: number;
  uniqueAnsweredQuestions: number;
  totalAttempts: number;
  correctAttempts: number;
  wrongAttempts: number;
  accuracyPercent: number | null; // null quando abaixo do mínimo de respostas
  avgTimeMs: number | null;
  masteryLevel: MasteryLevel;
  masteryReason: string;
  recentAccuracyPercent: number | null;
}

export interface StudyRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category: 'errors' | 'topic' | 'unanswered' | 'spaced_review' | 'improvement';
  title: string;
  description: string;
  actionLabel: string;
  actionHref: string;
}

export interface AppSettings {
  /** Quantos acertos consecutivos na revisão de erros são necessários para remover uma questão da fila */
  errorReviewRequiredStreak: number;
  /** Quantidade mínima de respostas para exibir percentual confiável por assunto */
  minAnswersForTopicPercent: number;
  /** Ocultar gabarito até confirmação no modo estudo por padrão */
  defaultHideAnswerUntilConfirm: boolean;
  /** Perfis salvos de simulado */
  savedExamProfiles: Array<{
    id: string;
    name: string;
    config: ExamConfig;
  }>;
}

/* ==========================================================================
   CORTEX STUDIO — MULTI-TRILHAS, SEGUNDO CÉREBRO & LANGGRAPH
   ========================================================================== */

export type TrackCategory =
  | 'certificacao'
  | 'concurso'
  | 'tecnologia'
  | 'idioma'
  | 'academico'
  | 'outro';

export interface StudyTrack {
  id: string;
  userId: string | null;
  slug: string;
  title: string;
  category: TrackCategory;
  description: string;
  accentColor: string;
  icon: string;
  vaultFolder: string;
  tutorPersona: string;
  examRules: string;
  isBuiltin: boolean;
  createdAt: string;
  updatedAt: string;
  activeRagConfig?: RagConfig;
  stats?: {
    totalQuestions: number;
    answeredUnique: number;
    accuracyPercent: number | null;
    notesCount: number;
    hasKnowledgeBase?: boolean;
  };
}

export type KnowledgeDocType =
  | 'conceito'
  | 'resumo'
  | 'erro'
  | 'syllabus'
  | 'lei_norma'
  | 'codigo'
  | 'moc';

export interface KnowledgeDocument {
  id: string;
  userId: string;
  trackId: string;
  topicId: string | null;
  title: string;
  relativePath: string;
  docType: KnowledgeDocType;
  contentMd: string;
  tags: string[];
  wikilinks: string[];
  contentHash: string;
  sourceOrigin: 'obsidian' | 'app' | 'ai_agent' | 'builtin_syllabus';
  lastSyncedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface GraphTraceStep {
  node: string;
  status: 'ok' | 'retried' | 'fallback' | 'skipped';
  durationMs: number;
  summary: string;
  details?: string;
}

export interface AgentGraphRunRecord {
  id: string;
  trackId: string | null;
  graphName: string;
  threadId: string;
  inputSummary: string;
  traceSteps: GraphTraceStep[];
  providerUsed: string | null;
  status: string;
  durationMs: number;
  createdAt: string;
}

export interface GeneratedQuestionDraft {
  enunciado: string;
  tipo: QuestionType;
  alternativas: Record<string, string>;
  respostaCorreta: string | string[];
  explicacao: string;
  topicId?: string | null;
  dificuldade?: 'basico' | 'intermediario' | 'avancado';
}

export interface AIExplanationWithTrace extends AIExplanationRecord {
  trace?: GraphTraceStep[];
  sources?: Array<{
    title: string;
    docType: string;
    relativePath?: string;
    sourceId?: string;
    citation?: string;
    retrievalScope?: string;
    isOfficial?: boolean;
    license?: string;
    locator?: string;
  }>;
  diagnosis?: string;
  a2uiMessages?: A2UIMessage[];
}

/* ==========================================================================
   INGESTÃO EM 2 CAMADAS, FILA NO POSTGRES & AGENTE ESPECIALISTA AUTO-RAG BI
   ========================================================================== */

export type RagStrategy =
  | 'lexical_fts'
  | 'semantic_vector'
  | 'hybrid_rrf'
  | 'hyde_hybrid'
  | 'hybrid_wikilink_graph'
  | 'hybrid_rerank_pro';

export interface RagConfig {
  strategy: RagStrategy;
  topK: number;
  chunkSize: number;
  chunkOverlap: number;
  autoSelected?: boolean;
  lastOptimizedAt?: string | null;
  winnerScore?: number | null;
}

export interface IngestionJobItem {
  id: string;
  jobId: string;
  chapterIndex: number;
  chapterTitle: string;
  status: 'pending' | 'processing' | 'done' | 'failed';
  attempts: number;
  errorMessage?: string | null;
}

export interface IngestionJob {
  id: string;
  trackId: string;
  sourceLabel: string;
  status: 'queued' | 'running' | 'completed' | 'paused' | 'failed';
  totalChars: number;
  totalChunks: number;
  totalChapters: number;
  completedChapters: number;
  notesCreated: number;
  topicsCreated: number;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RagCandidateMetric {
  strategy: RagStrategy;
  label: string;
  description: string;
  topK: number;
  hitRatePercent: number;
  mrr: number;
  termCoverageScore: number;
  contextRelevanceScore: number;
  faithfulnessScore: number;
  avgLatencyMs: number;
  speedScore: number;
  compositeScore: number;
  judgeNotes: string;
}

export interface RagQuestionAuditItem {
  codigo: string;
  question: string;
  topicName: string;
  baselineHit: boolean;
  winnerHit: boolean;
  winnerTopChunks: Array<{ title: string; preview: string; score: number }>;
  baselineTopChunks: Array<{ title: string; preview: string; score: number }>;
}

export interface RagExecutiveReport {
  headline: string;
  winnerRationale: string;
  gainAnalysis: string;
  tradeoffs: string;
  recommendations: string[];
}

export interface RagEvalRunRecord {
  id: string;
  trackId: string;
  status: string;
  datasetSize: number;
  chunksIndexed: number;
  winnerStrategy: RagStrategy;
  winnerConfig: RagConfig;
  baselineScore: number;
  winnerScore: number;
  gainPercent: number;
  candidatesMetrics: RagCandidateMetric[];
  perQuestionAudit: RagQuestionAuditItem[];
  executiveReport: RagExecutiveReport;
  appliedToTrack: boolean;
  durationMs: number;
  createdAt: string;
}
