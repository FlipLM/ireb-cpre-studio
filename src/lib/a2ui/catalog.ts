import { z } from 'zod';

export const CORTEX_A2UI_CATALOG_ID = 'cortex.study.v1' as const;

const PathBindingSchema = z.string().regex(/^@path:\/[a-zA-Z0-9_./-]+$/);

function bindable<T extends z.ZodTypeAny>(schema: T) {
  return z.union([schema, PathBindingSchema]);
}

const SaveToSecondBrainCallSchema = z.object({
  '@call': z.literal('save_to_second_brain'),
  params: z.object({
    trackId: z.string().min(1),
    questionCodigo: z.string().min(1),
    title: z.string().min(2).max(160),
    docType: z.enum(['erro', 'conceito']),
    tags: z.array(z.string()).max(12),
    wikilinks: z.array(z.string()).max(12),
    bodyMarkdown: z.string().min(10),
  }),
});

const RegenerateTutorCallSchema = z.object({
  '@call': z.literal('regenerate_tutor'),
  params: z.object({
    questionCodigo: z.string().min(1),
  }),
});

export const A2UIActionCallSchema = z.union([
  SaveToSecondBrainCallSchema,
  RegenerateTutorCallSchema,
]);

export type A2UIActionCall = z.infer<typeof A2UIActionCallSchema>;

export const MiniQuizOptionSchema = z.object({
  key: z.string().min(1).max(6),
  text: z.string().min(1),
});

export const MiniQuizItemSchema = z.object({
  id: z.string().min(1),
  prompt: z.string().min(4),
  options: z.array(MiniQuizOptionSchema).min(2).max(4),
  correctKey: z.string().min(1).max(6),
  explanation: z.string().min(4),
});

export type A2UIMiniQuizItem = z.infer<typeof MiniQuizItemSchema>;

export const DistractorItemSchema = z.object({
  key: z.string().min(1).max(6),
  text: z.string().min(1),
  isCorrect: z.boolean(),
  reason: z.string().min(1),
});

export type A2UIDistractorItem = z.infer<typeof DistractorItemSchema>;

export const EvidenceSourceItemSchema = z.object({
  title: z.string().min(1),
  docType: z.string().min(1),
  retrievalScope: z.string().optional(),
  isOfficial: z.boolean().optional(),
  citation: z.string().optional(),
  locator: z.string().optional(),
  license: z.string().optional(),
});

export type A2UIEvidenceSourceItem = z.infer<typeof EvidenceSourceItemSchema>;

export const NotePreviewSchema = z.object({
  title: z.string().min(1),
  tags: z.array(z.string()),
  wikilinks: z.array(z.string()),
});

export type A2UINotePreview = z.infer<typeof NotePreviewSchema>;

const ComparisonCardSchema = z.object({
  id: z.string().min(1),
  component: z.literal('ComparisonCard'),
  officialTitle: bindable(z.string()),
  officialRule: bindable(z.string()),
  officialSource: bindable(z.string()),
  academicTitle: bindable(z.string()),
  academicSummary: bindable(z.string()),
  academicCitation: bindable(z.string().nullable()),
  academicLocator: bindable(z.string().nullable()),
  academicLicense: bindable(z.string().nullable()),
});

const MiniQuizCardSchema = z.object({
  id: z.string().min(1),
  component: z.literal('MiniQuizCard'),
  title: bindable(z.string()),
  items: bindable(z.array(MiniQuizItemSchema)),
});

const DistractorMatrixSchema = z.object({
  id: z.string().min(1),
  component: z.literal('DistractorMatrix'),
  correctKeys: bindable(z.array(z.string())),
  summary: bindable(z.string()),
  items: bindable(z.array(DistractorItemSchema)),
});

const MemoryCalloutSchema = z.object({
  id: z.string().min(1),
  component: z.literal('MemoryCallout'),
  memoryTip: bindable(z.string()),
  practicalExample: bindable(z.string()),
});

const EvidenceCitationStripSchema = z.object({
  id: z.string().min(1),
  component: z.literal('EvidenceCitationStrip'),
  sources: bindable(z.array(EvidenceSourceItemSchema)),
});

const ActionBarSchema = z.object({
  id: z.string().min(1),
  component: z.literal('ActionBar'),
  notePreview: bindable(NotePreviewSchema),
  actions: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      variant: z.enum(['primary', 'secondary']),
      action: A2UIActionCallSchema,
    })
  ),
});

export const A2UIComponentSchema = z.discriminatedUnion('component', [
  ComparisonCardSchema,
  MiniQuizCardSchema,
  DistractorMatrixSchema,
  MemoryCalloutSchema,
  EvidenceCitationStripSchema,
  ActionBarSchema,
]);

export type A2UIComponent = z.infer<typeof A2UIComponentSchema>;

const CreateSurfaceMessageSchema = z.object({
  type: z.literal('createSurface'),
  surfaceId: z.string().min(1),
  '@catalogId': z.literal(CORTEX_A2UI_CATALOG_ID),
  title: z.string().optional(),
});

const UpdateDataModelMessageSchema = z.object({
  type: z.literal('updateDataModel'),
  surfaceId: z.string().min(1),
  data: z.record(z.string(), z.unknown()),
});

const UpdateComponentsMessageSchema = z.object({
  type: z.literal('updateComponents'),
  surfaceId: z.string().min(1),
  components: z.array(A2UIComponentSchema).min(1),
});

const DeleteSurfaceMessageSchema = z.object({
  type: z.literal('deleteSurface'),
  surfaceId: z.string().min(1),
});

export const A2UIMessageSchema = z.discriminatedUnion('type', [
  CreateSurfaceMessageSchema,
  UpdateDataModelMessageSchema,
  UpdateComponentsMessageSchema,
  DeleteSurfaceMessageSchema,
]);

export type A2UIMessage = z.infer<typeof A2UIMessageSchema>;

const UNSAFE_HTML_SCRIPT_REGEX = /<\s*script\b|javascript:|on(?:click|load|error)\s*=/i;

function scanForUnsafeMarkup(value: unknown, pathLabel: string, errors: string[]): void {
  if (typeof value === 'string') {
    if (UNSAFE_HTML_SCRIPT_REGEX.test(value)) {
      errors.push(`Conteúdo inseguro rejeitado em ${pathLabel}`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => scanForUnsafeMarkup(item, `${pathLabel}[${idx}]`, errors));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      scanForUnsafeMarkup(v, `${pathLabel}.${k}`, errors);
    }
  }
}

/**
 * Valida uma lista de mensagens A2UI v1.0 contra o catálogo autorizado `cortex.study.v1`.
 */
export function validateA2UISurface(messages: unknown): {
  valid: boolean;
  messages: A2UIMessage[];
  errors: string[];
} {
  if (!Array.isArray(messages) || messages.length === 0) {
    return {
      valid: false,
      messages: [],
      errors: ['Superfície A2UI deve ser um array não vazio de mensagens.'],
    };
  }

  const parsedMessages: A2UIMessage[] = [];
  const errors: string[] = [];

  messages.forEach((msg, index) => {
    const parsed = A2UIMessageSchema.safeParse(msg);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`msg[${index}].${issue.path.join('.')}: ${issue.message}`);
      }
      return;
    }
    scanForUnsafeMarkup(parsed.data, `msg[${index}]`, errors);
    parsedMessages.push(parsed.data);
  });

  const hasCreate = parsedMessages.some((m) => m.type === 'createSurface');
  if (!hasCreate) {
    errors.push('Superfície A2UI deve conter uma mensagem createSurface.');
  }

  return {
    valid: errors.length === 0,
    messages: errors.length === 0 ? parsedMessages : [],
    errors,
  };
}

/**
 * Resolve ponteiros declarativos `@path:/chave/subchave` contra o dataModel da superfície.
 */
export function resolveA2UIBinding<T>(
  value: unknown,
  dataModel: Record<string, unknown>,
  fallback?: T
): T {
  if (typeof value === 'string' && value.startsWith('@path:/')) {
    const segments = value
      .slice('@path:/'.length)
      .split('/')
      .filter(Boolean);
    let cursor: unknown = dataModel;
    for (const seg of segments) {
      if (cursor && typeof cursor === 'object' && seg in (cursor as Record<string, unknown>)) {
        cursor = (cursor as Record<string, unknown>)[seg];
      } else {
        return fallback as T;
      }
    }
    return (cursor !== undefined ? cursor : fallback) as T;
  }
  return (value !== undefined ? value : fallback) as T;
}

export interface AppliedA2UISurfaceState {
  surfaceId: string | null;
  catalogId: typeof CORTEX_A2UI_CATALOG_ID;
  title: string | null;
  dataModel: Record<string, unknown>;
  components: A2UIComponent[];
  deleted: boolean;
}

/**
 * Aplica sequencialmente mensagens A2UI v1.0 e retorna o estado consolidado da superfície.
 */
export function applyA2UIMessages(messages: A2UIMessage[]): AppliedA2UISurfaceState {
  let surfaceId: string | null = null;
  let title: string | null = null;
  let dataModel: Record<string, unknown> = {};
  let components: A2UIComponent[] = [];
  let deleted = false;

  for (const msg of messages) {
    switch (msg.type) {
      case 'createSurface':
        surfaceId = msg.surfaceId;
        title = msg.title ?? null;
        dataModel = {};
        components = [];
        deleted = false;
        break;
      case 'updateDataModel':
        if (!surfaceId || msg.surfaceId === surfaceId) {
          surfaceId = msg.surfaceId;
          dataModel = { ...dataModel, ...msg.data };
        }
        break;
      case 'updateComponents':
        if (!surfaceId || msg.surfaceId === surfaceId) {
          surfaceId = msg.surfaceId;
          const byId = new Map(components.map((c) => [c.id, c]));
          for (const comp of msg.components) {
            byId.set(comp.id, comp);
          }
          components = Array.from(byId.values());
        }
        break;
      case 'deleteSurface':
        if (!surfaceId || msg.surfaceId === surfaceId) {
          deleted = true;
          components = [];
        }
        break;
    }
  }

  return {
    surfaceId,
    catalogId: CORTEX_A2UI_CATALOG_ID,
    title,
    dataModel,
    components,
    deleted,
  };
}
