import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import {
  AIMessage,
  type BaseMessage,
  HumanMessage,
  SystemMessage,
} from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import type { z } from 'zod';

export interface ConfiguredLangChainModel {
  provider: 'groq' | 'cerebras' | 'openrouter' | 'gemini';
  modelName: string;
  displayLabel: string;
  llm: BaseChatModel;
}

export interface LangChainHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export interface LangChainTextResult {
  text: string;
  provider: string;
  modelName: string;
  displayLabel: string;
}

export interface LangChainStructuredResult<T> {
  data: T;
  provider: string;
  modelName: string;
  displayLabel: string;
  usedJsonFallback: boolean;
}

function extractTextFromContent(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part) {
          return String((part as { text?: unknown }).text ?? '');
        }
        return '';
      })
      .join('')
      .trim();
  }
  return '';
}

function extractJsonObject(raw: string): string {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

export function isAnyLangChainProviderConfigured(): boolean {
  return Boolean(
    (process.env.GROQ_API_KEY || '').trim() ||
      (process.env.CEREBRAS_API_KEY || '').trim() ||
      (process.env.OPENROUTER_API_KEY || '').trim() ||
      (process.env.GEMINI_API_KEY || '').trim()
  );
}

export function buildFreeLangChainModels(opts?: {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): ConfiguredLangChainModel[] {
  const temperature = opts?.temperature ?? 0.35;
  const maxTokens = opts?.maxTokens ?? 1600;
  const timeout = opts?.timeoutMs ?? 18000;
  const models: ConfiguredLangChainModel[] = [];

  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  if (groqKey) {
    const groqCandidates = [
      { id: 'llama-3.3-70b-versatile', label: 'Groq • Llama 3.3 70B' },
      { id: 'qwen/qwen3-32b', label: 'Groq • Qwen3 32B' },
    ];
    for (const m of groqCandidates) {
      models.push({
        provider: 'groq',
        modelName: m.id,
        displayLabel: m.label,
        llm: new ChatOpenAI({
          apiKey: groqKey,
          model: m.id,
          temperature,
          maxTokens,
          timeout,
          maxRetries: 0,
          configuration: {
            baseURL: 'https://api.groq.com/openai/v1',
          },
        }),
      });
    }
  }

  const cerebrasKey = (process.env.CEREBRAS_API_KEY || '').trim();
  if (cerebrasKey) {
    const cerebrasCandidates = [
      { id: 'llama-3.3-70b', label: 'Cerebras • Llama 3.3 70B' },
      { id: 'qwen-3-32b', label: 'Cerebras • Qwen 3 32B' },
    ];
    for (const m of cerebrasCandidates) {
      models.push({
        provider: 'cerebras',
        modelName: m.id,
        displayLabel: m.label,
        llm: new ChatOpenAI({
          apiKey: cerebrasKey,
          model: m.id,
          temperature,
          maxTokens,
          timeout,
          maxRetries: 0,
          configuration: {
            baseURL: 'https://api.cerebras.ai/v1',
          },
        }),
      });
    }
  }

  const openrouterKey = (process.env.OPENROUTER_API_KEY || '').trim();
  if (openrouterKey) {
    models.push({
      provider: 'openrouter',
      modelName: 'openrouter/free',
      displayLabel: 'OpenRouter • Auto Free',
      llm: new ChatOpenAI({
        apiKey: openrouterKey,
        model: 'openrouter/free',
        temperature,
        maxTokens,
        timeout,
        maxRetries: 0,
        configuration: {
          baseURL: 'https://openrouter.ai/api/v1',
          defaultHeaders: {
            'HTTP-Referer': 'https://cortex-studio.local',
            'X-Title': 'Cortex Studio',
          },
        },
      }),
    });
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (geminiKey) {
    const configuredModel = (process.env.GEMINI_MODEL || '').trim();
    const geminiCandidates = Array.from(
      new Set([configuredModel, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean))
    );
    for (const modelId of geminiCandidates) {
      models.push({
        provider: 'gemini',
        modelName: modelId,
        displayLabel: `Gemini • ${modelId}`,
        llm: new ChatGoogleGenerativeAI({
          apiKey: geminiKey,
          model: modelId,
          temperature,
          maxOutputTokens: maxTokens,
          maxRetries: 0,
        }),
      });
    }
  }

  return models;
}

export function getFallbackChainModel(opts?: {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}) {
  const models = buildFreeLangChainModels(opts);
  if (models.length === 0) return null;
  const [primary, ...rest] = models;
  if (rest.length === 0) return primary.llm;
  return primary.llm.withFallbacks({
    fallbacks: rest.map((m) => m.llm),
  });
}

function buildMessages(params: {
  systemPrompt: string;
  userPrompt: string;
  history?: LangChainHistoryItem[];
}): BaseMessage[] {
  const messages: BaseMessage[] = [new SystemMessage(params.systemPrompt)];
  for (const h of params.history ?? []) {
    if (!h.text.trim()) continue;
    messages.push(h.role === 'model' ? new AIMessage(h.text) : new HumanMessage(h.text));
  }
  messages.push(new HumanMessage(params.userPrompt));
  return messages;
}

export async function invokeTextWithLangChain(params: {
  systemPrompt: string;
  userPrompt: string;
  history?: LangChainHistoryItem[];
  temperature?: number;
  maxTokens?: number;
}): Promise<LangChainTextResult> {
  const models = buildFreeLangChainModels({
    temperature: params.temperature ?? 0.4,
    maxTokens: params.maxTokens ?? 1400,
  });

  if (models.length === 0) {
    throw new Error('Nenhum provedor de IA configurado no servidor.');
  }

  const messages = buildMessages(params);
  const errors: string[] = [];

  for (const entry of models) {
    try {
      const response = await entry.llm.invoke(messages);
      const text = extractTextFromContent(response.content);
      if (text) {
        return {
          text,
          provider: entry.provider,
          modelName: entry.modelName,
          displayLabel: entry.displayLabel,
        };
      }
      errors.push(`${entry.displayLabel}: resposta vazia`);
    } catch (err) {
      errors.push(
        `${entry.displayLabel}: ${err instanceof Error ? err.message : 'erro desconhecido'}`
      );
    }
  }

  throw new Error(`Cascata LangChain indisponível (${errors.slice(0, 3).join(' | ')})`);
}

export async function invokeStructuredWithLangChain<T extends z.ZodTypeAny>(params: {
  schema: T;
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<LangChainStructuredResult<z.infer<T>>> {
  const models = buildFreeLangChainModels({
    temperature: params.temperature ?? 0.25,
    maxTokens: params.maxTokens ?? 2000,
  });

  if (models.length === 0) {
    throw new Error('Nenhum provedor de IA configurado no servidor.');
  }

  const messages = buildMessages({
    systemPrompt: `${params.systemPrompt}\n\nRETORNE EXCLUSIVAMENTE JSON VÁLIDO compatível com o schema solicitado.`,
    userPrompt: params.userPrompt,
  });

  const errors: string[] = [];

  for (const entry of models) {
    // 1. Tenta structured output nativo do LangChain
    try {
      const structuredModel = entry.llm.withStructuredOutput(params.schema);
      const rawOut = await structuredModel.invoke(messages);
      const validated = params.schema.safeParse(rawOut);
      if (validated.success) {
        return {
          data: validated.data,
          provider: entry.provider,
          modelName: entry.modelName,
          displayLabel: entry.displayLabel,
          usedJsonFallback: false,
        };
      }
    } catch {
      // Alguns modelos free não aceitam tool-calling estrito; cai para JSON puro abaixo
    }

    // 2. Fallback: saída JSON direta validada por Zod
    try {
      const response = await entry.llm.invoke(messages);
      const text = extractTextFromContent(response.content);
      const jsonText = extractJsonObject(text);
      const parsedJson = JSON.parse(jsonText);
      const validated = params.schema.safeParse(parsedJson);
      if (validated.success) {
        return {
          data: validated.data,
          provider: entry.provider,
          modelName: entry.modelName,
          displayLabel: entry.displayLabel,
          usedJsonFallback: true,
        };
      }
      errors.push(`${entry.displayLabel}: JSON fora do schema Zod`);
    } catch (err) {
      errors.push(
        `${entry.displayLabel}: ${err instanceof Error ? err.message : 'erro ao parsear JSON'}`
      );
    }
  }

  throw new Error(`Structured Output LangChain falhou (${errors.slice(0, 3).join(' | ')})`);
}
