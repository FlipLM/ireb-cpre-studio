import { normalizeAnswerSet } from '@/lib/evaluation';
import {
  CORTEX_A2UI_CATALOG_ID,
  validateA2UISurface,
  type A2UIDistractorItem,
  type A2UIEvidenceSourceItem,
  type A2UIMessage,
  type A2UIMiniQuizItem,
} from '@/lib/a2ui/catalog';

export interface MiniQuizInputItem {
  prompt: string;
  options: Array<{ key: string; text: string }>;
  correctKey: string;
  explanation: string;
}

export interface SuggestedBrainNote {
  title: string;
  tags?: string[];
  wikilinks?: string[];
}

export interface BuildTutorSurfaceParams {
  question: {
    codigo: string;
    enunciado: string;
    alternativas: Record<string, string>;
    resposta_correta: string | string[];
    explicacao?: string | null;
    topicName?: string | null;
  };
  track: {
    id: string;
    title: string;
    slug?: string;
  };
  explanation: {
    diagnosis?: string | null;
    conceptSummary: string;
    distractorsAnalysis: string;
    memoryTip: string;
    practicalExample: string;
  };
  sources?: A2UIEvidenceSourceItem[];
  miniQuiz?: MiniQuizInputItem[];
  suggestedNote?: SuggestedBrainNote;
}

function buildSynthesizedMiniQuiz(params: BuildTutorSurfaceParams): A2UIMiniQuizItem[] {
  const { question, track, explanation } = params;
  const correctKeys = normalizeAnswerSet(question.resposta_correta);
  const altEntries = Object.entries(question.alternativas);
  const firstCorrect = altEntries.find(([k]) => correctKeys.includes(k)) ?? altEntries[0];
  const distractors = altEntries.filter(([k]) => !correctKeys.includes(k));
  const topicLabel = question.topicName || track.title;

  const firstWrong = distractors[0];
  const secondWrong = distractors[1] ?? distractors[0];
  const shortSummary = explanation.conceptSummary.split(/\n+/)[0]?.slice(0, 180) || topicLabel;

  const item1: A2UIMiniQuizItem = {
    id: 'mq-1',
    prompt: `Sobre "${topicLabel}", qual afirmação reflete o critério cobrado nesta questão (${question.codigo})?`,
    options: [
      {
        key: 'A',
        text: firstCorrect
          ? firstCorrect[1].slice(0, 140)
          : `Aplicar o conceito oficial de ${topicLabel}.`,
      },
      {
        key: 'B',
        text: firstWrong
          ? firstWrong[1].slice(0, 140)
          : 'Ignorar escopo e rastreabilidade definidos pela base oficial.',
      },
      {
        key: 'C',
        text: secondWrong && secondWrong !== firstWrong
          ? secondWrong[1].slice(0, 140)
          : 'Trocar o papel/artefato padrão por decisão informal sem validação.',
      },
    ],
    correctKey: 'A',
    explanation: `O gabarito oficial (${correctKeys.join(', ')}) confirma essa regra. ${shortSummary}`,
  };

  const hasNegation = /\b(EXCETO|ERRADA|ERRADAS|INCORRETO|INCORRETAS|NÃO)\b/i.test(
    question.enunciado
  );

  const item2: A2UIMiniQuizItem = hasNegation
    ? {
        id: 'mq-2',
        prompt: 'Qual estratégia evita erro de leitura em questões com EXCETO/NÃO como esta?',
        options: [
          {
            key: 'A',
            text: 'Avaliar cada alternativa individualmente como Verdadeira ou Falsa antes de escolher a exceção.',
          },
          {
            key: 'B',
            text: 'Marcar a primeira alternativa verdadeira que parecer familiar no texto.',
          },
          {
            key: 'C',
            text: 'Desconsiderar o comando negativo do enunciado ao comparar distratores.',
          },
        ],
        correctKey: 'A',
        explanation: explanation.memoryTip.slice(0, 220),
      }
    : {
        id: 'mq-2',
        prompt: `Em prova da trilha ${track.title}, por que a alternativa ${firstWrong?.[0] ?? 'distratora'} está errada?`,
        options: [
          {
            key: 'A',
            text: 'Porque contradiz, restringe indevidamente ou foge do critério exigido no enunciado.',
          },
          {
            key: 'B',
            text: 'Porque termos longos sempre indicam alternativa falsa no exame.',
          },
          {
            key: 'C',
            text: 'Porque definições oficiais são opcionais frente a exemplos práticos.',
          },
        ],
        correctKey: 'A',
        explanation: `Regra prática: ${explanation.memoryTip.slice(0, 220)}`,
      };

  return [item1, item2];
}

function buildDistractorItems(
  alternativas: Record<string, string>,
  correctKeys: string[],
  distractorsAnalysis: string
): A2UIDistractorItem[] {
  const lines = distractorsAnalysis
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return Object.entries(alternativas).map(([key, text]) => {
    const isCorrect = correctKeys.includes(key);
    const matchingLine = lines.find((line) =>
      new RegExp(`(?:alternativa\\s+${key}\\b|^\\W*${key}\\s*[:.\\-\\)])`, 'i').test(line)
    );
    const reason = isCorrect
      ? 'Faz parte do gabarito oficial.'
      : matchingLine
        ? matchingLine.replace(/^[-•*]\s*/, '')
        : 'Distrator incompatível com o critério avaliado na questão.';
    return { key, text, isCorrect, reason };
  });
}

function normalizeTag(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
}

/**
 * Compõe uma superfície declarativa A2UI v1.0 validada contra o catálogo `cortex.study.v1`
 * para o Tutor LangGraph (comparativo oficial vs. acadêmico, mini-quiz interativo e ação @call).
 */
export function buildTutorA2UISurface(params: BuildTutorSurfaceParams): A2UIMessage[] {
  const { question, track, explanation, sources = [] } = params;
  const surfaceId = `tutor-${question.codigo.toLowerCase().replace(/[^a-z0-9_-]/g, '-')}`;
  const correctKeys = normalizeAnswerSet(question.resposta_correta);
  const topicLabel = question.topicName || track.title;

  const officialSources = sources.filter(
    (s) => s.isOfficial || s.retrievalScope === 'official_core' || s.docType === 'syllabus'
  );
  const academicSources = sources.filter(
    (s) =>
      s.retrievalScope === 'foundation_supplement' ||
      s.retrievalScope === 'advanced' ||
      (!s.isOfficial && s.docType === 'chunk')
  );

  const primaryOfficial = officialSources[0];
  const primaryAcademic = academicSources[0];

  const officialRuleText =
    question.explicacao && question.explicacao.trim().length > 0
      ? question.explicacao.trim()
      : explanation.conceptSummary;

  const academicSummaryText = primaryAcademic
    ? explanation.conceptSummary
    : 'Nenhuma passagem acadêmica complementar adicional foi retornada para esta consulta — prevalece exclusivamente a regra da Base Oficial acima.';

  const rawQuiz = (params.miniQuiz ?? [])
    .filter(
      (q) =>
        q.prompt.trim().length >= 4 &&
        Array.isArray(q.options) &&
        q.options.length >= 2 &&
        q.explanation.trim().length >= 4
    )
    .slice(0, 3)
    .map((q, idx) => ({
      id: `mq-${idx + 1}`,
      prompt: q.prompt.trim(),
      options: q.options.slice(0, 4).map((o) => ({ key: o.key.trim(), text: o.text.trim() })),
      correctKey: q.correctKey.trim(),
      explanation: q.explanation.trim(),
    }));

  const miniQuizItems = rawQuiz.length >= 2 ? rawQuiz : buildSynthesizedMiniQuiz(params);
  const distractorItems = buildDistractorItems(
    question.alternativas,
    correctKeys,
    explanation.distractorsAnalysis
  );

  const trackSlugTag = normalizeTag(track.slug || track.id) || 'estudo';
  const topicTag = normalizeTag(topicLabel) || 'conceito';
  const suggestedTags = Array.from(
    new Set(
      [
        trackSlugTag,
        topicTag,
        'revisao-a2ui',
        ...(params.suggestedNote?.tags ?? []).map(normalizeTag),
      ].filter(Boolean)
    )
  ).slice(0, 6);

  const mocWikilink =
    track.id === 'scrum-fl' ? '_MOC-SCRUM-FL' : '_MOC-IREB-CPRE-FL';
  const sourceWikilinks = sources
    .map((s) => s.title.replace(/[\[\]|]/g, '').trim())
    .filter(Boolean)
    .slice(0, 3);
  const suggestedWikilinks = Array.from(
    new Set([mocWikilink, ...(params.suggestedNote?.wikilinks ?? []), ...sourceWikilinks])
  ).slice(0, 5);

  const noteTitle =
    params.suggestedNote?.title?.trim() || `${question.codigo} — ${topicLabel}`;

  const citationsSection =
    sources.length > 0
      ? sources
          .map(
            (s) =>
              `- **${s.title}** (${s.isOfficial || s.retrievalScope === 'official_core' ? 'Base Oficial' : 'Complemento'}${s.locator ? ` • ${s.locator}` : ''})${s.citation ? ` — ${s.citation}` : ''}`
          )
          .join('\n')
      : `- Base Curricular da Trilha ${track.title}`;

  const bodyMarkdown = [
    `## Questão ${question.codigo} (${topicLabel})`,
    '',
    `**Gabarito oficial:** ${correctKeys.join(', ')}`,
    '',
    '### Regra Oficial / Síntese do Conceito',
    explanation.conceptSummary,
    '',
    '### Análise das Alternativas',
    explanation.distractorsAnalysis,
    '',
    '### Dica de Memorização & Aplicação',
    `- **Memorização:** ${explanation.memoryTip}`,
    `- **Aplicação prática:** ${explanation.practicalExample}`,
    '',
    '### Fontes e Localizadores',
    citationsSection,
    '',
    `Conexões: ${suggestedWikilinks.map((w) => `[[${w}]]`).join(' • ')}`,
  ].join('\n');

  const dataModel: Record<string, unknown> = {
    comparison: {
      officialTitle: primaryOfficial?.title ?? `Base Oficial • ${track.title}`,
      officialRule: officialRuleText,
      officialSource: primaryOfficial
        ? `${primaryOfficial.title}${primaryOfficial.locator && primaryOfficial.locator !== 'localizador indisponível' ? ` (${primaryOfficial.locator})` : ''}`
        : `Gabarito & Base Oficial ${track.title}`,
      academicTitle: primaryAcademic?.title ?? 'Complemento Acadêmico',
      academicSummary: academicSummaryText,
      academicCitation: primaryAcademic?.citation ?? null,
      academicLocator: primaryAcademic?.locator ?? null,
      academicLicense: primaryAcademic?.license ?? null,
    },
    miniQuiz: {
      title: 'Mini-quiz de verificação (fixação ativa)',
      items: miniQuizItems,
    },
    distractors: {
      correctKeys,
      summary: explanation.distractorsAnalysis,
      items: distractorItems,
    },
    memory: {
      memoryTip: explanation.memoryTip,
      practicalExample: explanation.practicalExample,
    },
    evidence: {
      sources: sources.map((s) => ({
        title: s.title,
        docType: s.docType,
        ...(s.retrievalScope ? { retrievalScope: s.retrievalScope } : {}),
        ...(typeof s.isOfficial === 'boolean' ? { isOfficial: s.isOfficial } : {}),
        ...(s.citation ? { citation: s.citation } : {}),
        ...(s.locator ? { locator: s.locator } : {}),
        ...(s.license ? { license: s.license } : {}),
      })),
    },
    notePreview: {
      title: noteTitle,
      tags: suggestedTags,
      wikilinks: suggestedWikilinks,
    },
  };

  const messages: A2UIMessage[] = [
    {
      type: 'createSurface',
      surfaceId,
      '@catalogId': CORTEX_A2UI_CATALOG_ID,
      title: `Tutor Interativo A2UI — ${question.codigo}`,
    },
    {
      type: 'updateDataModel',
      surfaceId,
      data: dataModel,
    },
    {
      type: 'updateComponents',
      surfaceId,
      components: [
        {
          id: 'cmp-comparison',
          component: 'ComparisonCard',
          officialTitle: '@path:/comparison/officialTitle',
          officialRule: '@path:/comparison/officialRule',
          officialSource: '@path:/comparison/officialSource',
          academicTitle: '@path:/comparison/academicTitle',
          academicSummary: '@path:/comparison/academicSummary',
          academicCitation: '@path:/comparison/academicCitation',
          academicLocator: '@path:/comparison/academicLocator',
          academicLicense: '@path:/comparison/academicLicense',
        },
        {
          id: 'cmp-distractors',
          component: 'DistractorMatrix',
          correctKeys: '@path:/distractors/correctKeys',
          summary: '@path:/distractors/summary',
          items: '@path:/distractors/items',
        },
        {
          id: 'cmp-mini-quiz',
          component: 'MiniQuizCard',
          title: '@path:/miniQuiz/title',
          items: '@path:/miniQuiz/items',
        },
        {
          id: 'cmp-memory',
          component: 'MemoryCallout',
          memoryTip: '@path:/memory/memoryTip',
          practicalExample: '@path:/memory/practicalExample',
        },
        {
          id: 'cmp-evidence',
          component: 'EvidenceCitationStrip',
          sources: '@path:/evidence/sources',
        },
        {
          id: 'cmp-actions',
          component: 'ActionBar',
          notePreview: '@path:/notePreview',
          actions: [
            {
              id: 'act-save-brain',
              label: 'Salvar nota no Segundo Cérebro',
              variant: 'primary',
              action: {
                '@call': 'save_to_second_brain',
                params: {
                  trackId: track.id,
                  questionCodigo: question.codigo,
                  title: noteTitle,
                  docType: 'erro',
                  tags: suggestedTags,
                  wikilinks: suggestedWikilinks,
                  bodyMarkdown,
                },
              },
            },
            {
              id: 'act-regen-tutor',
              label: 'Gerar nova variação A2UI',
              variant: 'secondary',
              action: {
                '@call': 'regenerate_tutor',
                params: {
                  questionCodigo: question.codigo,
                },
              },
            },
          ],
        },
      ],
    },
  ];

  const check = validateA2UISurface(messages);
  if (!check.valid) {
    throw new Error(`Falha ao validar superfície A2UI: ${check.errors.join('; ')}`);
  }
  return check.messages;
}
