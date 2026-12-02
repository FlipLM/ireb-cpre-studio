import { describe, expect, it } from 'vitest';
import {
  applyA2UIMessages,
  CORTEX_A2UI_CATALOG_ID,
  resolveA2UIBinding,
  validateA2UISurface,
  type A2UIMessage,
} from '@/lib/a2ui/catalog';
import { buildTutorA2UISurface } from '@/lib/a2ui/tutor-surface-builder';
import { runTutorGraph } from '@/lib/ai/graphs/tutor-graph';
import type { QuestionWithProgress, StudyTrack } from '@/types/domain';

const TEST_TRACK: StudyTrack = {
  id: 'ireb-cpre-fl',
  userId: null,
  slug: 'ireb-cpre-fl',
  title: 'IREB CPRE-FL',
  category: 'certificacao',
  description: 'Trilha oficial IREB CPRE-FL.',
  accentColor: '#4f46e5',
  icon: 'GraduationCap',
  vaultFolder: '10-Trilhas/ireb-cpre-fl',
  tutorPersona: 'Tutor oficial IREB CPRE-FL.',
  examRules: 'Syllabus IREB v3.2',
  isBuiltin: true,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

const TEST_QUESTION: QuestionWithProgress = {
  numero: 42,
  codigo: 'ID-042',
  enunciado: 'Por que a matriz de rastreabilidade é usada na Engenharia de Requisitos?',
  tipo: 'unica',
  quantidade_respostas: '1 resposta correta',
  alternativas: {
    A: 'Para ligar requisitos às fontes, casos de teste e impactos de mudança.',
    B: 'Para substituir o documento de visão do sistema.',
    C: 'Para eliminar reuniões com stakeholders.',
  },
  resposta_correta: 'A',
  explicacao: 'A matriz de rastreabilidade garante análise de impacto e cobertura de testes.',
  imagem: null,
  print: null,
  trackId: 'ireb-cpre-fl',
  managedImageUrl: null,
  imageMissing: false,
  adminMinSelections: null,
  adminMaxSelections: null,
  progress: {
    attemptsCount: 1,
    correctCount: 0,
    wrongCount: 1,
    lastAttemptAt: '2026-12-02T00:00:00.000Z',
    lastSelectedAnswers: ['B'],
    lastIsCorrect: false,
    avgTimeMs: 4000,
    isFavorite: false,
    notesCount: 0,
    needsErrorReview: true,
    spacedRepetition: null,
    topicId: 'eu6',
    topicName: 'EU6 — Rastreabilidade e Mudanças',
  },
};

describe('A2UI v1.0 Protocol, Catalog & LangGraph Tutor Integration', () => {
  it('validates cortex.study.v1 surfaces and rejects unauthorized components or script injections', () => {
    const built = buildTutorA2UISurface({
      question: TEST_QUESTION,
      track: TEST_TRACK,
      explanation: {
        conceptSummary: 'Rastreabilidade conecta requisitos à origem e aos testes.',
        distractorsAnalysis:
          '• Alternativa B: incorreta porque não substitui visão.\n• Alternativa C: incorreta porque não elimina stakeholders.',
        memoryTip: 'Rastreabilidade = origem + impacto + teste.',
        practicalExample: 'Antes de alterar um requisito, consulte a matriz de rastreabilidade.',
      },
      sources: [
        {
          title: 'EU6 — Rastreabilidade e Mudanças',
          docType: 'syllabus',
          retrievalScope: 'official_core',
          isOfficial: true,
          locator: 'eu6-rastreabilidade',
        },
        {
          title: 'RE-L12 Traceability',
          docType: 'chunk',
          retrievalScope: 'foundation_supplement',
          isOfficial: false,
          citation: 'RE-L12 Traceability • Benjamin Leiding • CC-BY-SA-4.0 • p. 9',
          locator: 'p. 9',
          license: 'CC-BY-SA-4.0',
        },
      ],
    });

    const check = validateA2UISurface(built);
    expect(check.valid).toBe(true);
    expect(check.errors).toEqual([]);

    const unauthorized = validateA2UISurface([
      { type: 'createSurface', surfaceId: 'bad', '@catalogId': CORTEX_A2UI_CATALOG_ID },
      {
        type: 'updateComponents',
        surfaceId: 'bad',
        components: [{ id: 'x', component: 'RawHtmlScriptWidget', html: '<script>alert(1)</script>' }],
      },
    ]);
    expect(unauthorized.valid).toBe(false);
    expect(unauthorized.errors.length).toBeGreaterThan(0);

    const xssPayload = validateA2UISurface([
      { type: 'createSurface', surfaceId: 'xss', '@catalogId': CORTEX_A2UI_CATALOG_ID },
      {
        type: 'updateComponents',
        surfaceId: 'xss',
        components: [
          {
            id: 'm1',
            component: 'MemoryCallout',
            memoryTip: '<script>alert(1)</script>',
            practicalExample: 'ok',
          },
        ],
      },
    ]);
    expect(xssPayload.valid).toBe(false);
  });

  it('resolves @path bindings and composes ComparisonCard, 2-item MiniQuizCard and @call ActionBar', () => {
    const messages = buildTutorA2UISurface({
      question: TEST_QUESTION,
      track: TEST_TRACK,
      explanation: {
        conceptSummary: 'Rastreabilidade bi-direcional facilita análise de impacto.',
        distractorsAnalysis: '• Alternativa B: incorreta.\n• Alternativa C: incorreta.',
        memoryTip: 'Bidirecional: frente e verso.',
        practicalExample: 'Use matrizes requisito × caso de teste.',
      },
      sources: [
        {
          title: 'EU6 — Rastreabilidade',
          docType: 'syllabus',
          retrievalScope: 'official_core',
          isOfficial: true,
        },
        {
          title: 'RE-L12 Traceability',
          docType: 'chunk',
          retrievalScope: 'foundation_supplement',
          isOfficial: false,
          citation: 'RE-L12 Traceability • p. 9',
          locator: 'p. 9',
          license: 'CC-BY-SA-4.0',
        },
      ],
    });

    const applied = applyA2UIMessages(messages);
    expect(applied.deleted).toBe(false);
    expect(applied.catalogId).toBe(CORTEX_A2UI_CATALOG_ID);

    const comparison = applied.components.find((c) => c.component === 'ComparisonCard');
    expect(comparison?.component).toBe('ComparisonCard');
    if (comparison?.component === 'ComparisonCard') {
      expect(resolveA2UIBinding<string | null>(comparison.academicLocator, applied.dataModel)).toBe(
        'p. 9'
      );
      expect(resolveA2UIBinding<string>(comparison.officialTitle, applied.dataModel)).toContain(
        'EU6'
      );
    }

    const quiz = applied.components.find((c) => c.component === 'MiniQuizCard');
    expect(quiz?.component).toBe('MiniQuizCard');
    if (quiz?.component === 'MiniQuizCard') {
      const items = resolveA2UIBinding<Array<{ id: string }>>(quiz.items, applied.dataModel, []);
      expect(items.length).toBeGreaterThanOrEqual(2);
    }

    const actions = applied.components.find((c) => c.component === 'ActionBar');
    expect(actions?.component).toBe('ActionBar');
    if (actions?.component === 'ActionBar') {
      const saveBtn = actions.actions.find(
        (a) => a.action['@call'] === 'save_to_second_brain'
      );
      expect(saveBtn).toBeDefined();
      if (saveBtn && saveBtn.action['@call'] === 'save_to_second_brain') {
        expect(saveBtn.action.params.tags.length).toBeGreaterThanOrEqual(2);
        expect(saveBtn.action.params.wikilinks.length).toBeGreaterThanOrEqual(1);
        expect(saveBtn.action.params.bodyMarkdown).toContain('[[');
      }
    }
  });

  it('runs tutorWorkflow with compose_a2ui_surface node and outputs valid A2UI messages', async () => {
    const result = await runTutorGraph({
      question: TEST_QUESTION,
      track: TEST_TRACK,
      supabase: null,
      userId: null,
    });

    expect(result.trace.some((step) => step.node === 'compose_a2ui_surface')).toBe(true);
    const check = validateA2UISurface(result.a2uiMessages as A2UIMessage[]);
    expect(check.valid).toBe(true);
    expect(check.messages.some((m) => m.type === 'updateComponents')).toBe(true);
  });
});
