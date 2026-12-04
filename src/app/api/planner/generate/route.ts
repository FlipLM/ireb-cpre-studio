import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  invokeStructuredWithLangChain,
  isAnyLangChainProviderConfigured,
} from '@/lib/ai/langchain/model-factory';
import {
  addDaysIso,
  buildGenericFallbackPlan,
  buildIreb30DayBlueprint,
  type BlueprintItemSeed,
} from '@/lib/planner/ireb-cpre-blueprint';
import { saveGeneratedPlan } from '@/lib/planner/store';
import {
  generatePlannerSchema,
  plannerPracticeModeSchema,
  plannerPrioritySchema,
} from '@/lib/planner/types';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';
import { DEFAULT_TOPICS } from '@/lib/taxonomy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const aiGeneratedPlanSchema = z.object({
  planTitle: z.string().min(3).max(140),
  goalSummary: z.string().min(5).max(500),
  days: z
    .array(
      z.object({
        dayNumber: z.number().int().min(1).max(60),
        unitLabel: z.string().min(1).max(60),
        title: z.string().min(3).max(140),
        objective: z.string().min(5).max(500),
        priority: plannerPrioritySchema.default('normal'),
        topicId: z.string().nullable().default(null),
        practiceMode: plannerPracticeModeSchema.default('topic'),
        targetQuestions: z.number().int().min(0).max(120).default(15),
        explanationMd: z.string().min(40).max(8000),
        youtubeSearchQuery: z.string().min(3).max(120),
        referenceTitle: z.string().min(2).max(140),
        checklist: z.array(z.string().min(3).max(200)).min(2).max(6),
      })
    )
    .min(3)
    .max(60),
});

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = generatePlannerSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Parâmetros inválidos para gerar cronograma.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const { trackId, startDate, durationDays, dailyMinutes, focusNotes } = parsed.data;

    // 1. Se for IREB 30 dias padrão sem foco customizado, usa o blueprint oficial completo com os 9 PDFs
    if (trackId === 'ireb-cpre-fl' && durationDays === 30 && !focusNotes) {
      const bp = buildIreb30DayBlueprint(startDate);
      const saved = await saveGeneratedPlan(supabase, user.id, trackId, bp.plan, bp.items);
      return NextResponse.json(
        { ...saved, provider: 'IREB Official Blueprint', usedFallback: false },
        { status: 201 }
      );
    }

    // 2. Carregar dados reais da trilha e tópicos
    const { data: trackRow } = await supabase
      .from('study_tracks')
      .select('id, title, category, description, exam_rules')
      .eq('id', trackId)
      .maybeSingle();

    const { data: topicRows } = await supabase
      .from('track_topics')
      .select('id, name, description')
      .eq('track_id', trackId)
      .order('sort_order', { ascending: true });

    const trackTitle = String(trackRow?.title ?? trackId);
    const trackCategory = String(trackRow?.category ?? 'certificacao');
    const examRules = String(trackRow?.exam_rules ?? '');
    const topics =
      topicRows && topicRows.length > 0
        ? topicRows.map((t) => ({
            id: String(t.id),
            name: String(t.name),
            description: String(t.description ?? ''),
          }))
        : trackId === 'ireb-cpre-fl'
        ? DEFAULT_TOPICS.map((t) => ({ id: t.id, name: t.name, description: t.description }))
        : [];

    // 3. Tentar geração via LangChain quando configurado
    if (isAnyLangChainProviderConfigured()) {
      try {
        const topicsText =
          topics.length > 0
            ? topics.map((t) => `- ${t.id}: ${t.name} (${t.description})`).join('\n')
            : '- Sem tópicos prévios cadastrados; estruture módulos coerentes com a trilha.';

        const aiRes = await invokeStructuredWithLangChain({
          schema: aiGeneratedPlanSchema,
          temperature: 0.3,
          maxTokens: 3800,
          systemPrompt: [
            'Você é um especialista em planejamento de estudos para certificações e concursos públicos.',
            'Crie um cronograma diário prático, progressivo e realista em português (PT-BR).',
            'Regras obrigatórias:',
            '- Cada dia deve conter explicação didática clara em Markdown (conceitos, quadros ou exemplos e pegadinhas comuns).',
            '- Para videoaulas, forneça APENAS termos de busca limpos em `youtubeSearchQuery` (NUNCA invente URLs de watch?v=).',
            '- Inclua revisões espaçadas e simulados periódicos.',
            `- Use exatamente ${durationDays} dias se possível (ou até 30 blocos bem distribuídos cobrindo todo o período).`,
          ].join('\n'),
          userPrompt: [
            `Trilha: ${trackTitle} (${trackCategory})`,
            examRules ? `Regras da banca/exame: ${examRules}` : '',
            `Data de início: ${startDate} | Duração: ${durationDays} dias | Tempo diário: ${dailyMinutes} min`,
            focusNotes ? `Preferências/foco do aluno: ${focusNotes}` : '',
            `Tópicos disponíveis:\n${topicsText}`,
          ]
            .filter(Boolean)
            .join('\n\n'),
        });

        const allowedTopicIds = new Set(topics.map((t) => t.id));
        const mappedItems: BlueprintItemSeed[] = aiRes.data.days.map((d, idx) => {
          const dayNum = Math.min(durationDays, Math.max(1, d.dayNumber || idx + 1));
          return {
            dayNumber: dayNum,
            weekNumber: Math.max(1, Math.ceil(dayNum / 7)),
            scheduledDate: addDaysIso(startDate, dayNum - 1),
            unitLabel: d.unitLabel,
            title: d.title,
            objective: d.objective,
            priority: d.priority,
            estimatedMinutes: dailyMinutes,
            topicId: d.topicId && allowedTopicIds.has(d.topicId) ? d.topicId : null,
            practiceMode: d.practiceMode,
            targetQuestions: d.targetQuestions,
            targetSecondsPerQ: 100,
            explanationMd: d.explanationMd,
            pdfUrl: null,
            videos: [
              {
                title: `Buscar aula no YouTube: ${d.youtubeSearchQuery}`,
                url: `https://www.youtube.com/results?search_query=${encodeURIComponent(d.youtubeSearchQuery)}`,
                lang: 'PT-BR',
              },
            ],
            references: [
              {
                label: d.referenceTitle,
                url: '/cerebro',
                sourceType: 'official',
              },
            ],
            checklist: d.checklist.map((text, cIdx) => ({
              id: `ai-d${dayNum}-c${cIdx + 1}`,
              text,
              done: false,
            })),
          };
        });

        const saved = await saveGeneratedPlan(
          supabase,
          user.id,
          trackId,
          {
            title: aiRes.data.planTitle,
            goalSummary: aiRes.data.goalSummary,
            startDate,
            targetDate: addDaysIso(startDate, durationDays - 1),
            dailyMinutes,
          },
          mappedItems
        );
        return NextResponse.json(
          { ...saved, provider: aiRes.displayLabel, usedFallback: false },
          { status: 201 }
        );
      } catch {
        // cai para fallback determinístico abaixo
      }
    }

    // 4. Fallback determinístico garantido
    const fallback =
      trackId === 'ireb-cpre-fl'
        ? buildIreb30DayBlueprint(startDate)
        : buildGenericFallbackPlan({
            trackTitle,
            trackCategory,
            startDate,
            durationDays,
            dailyMinutes,
            topics,
            focusNotes,
          });

    const saved = await saveGeneratedPlan(
      supabase,
      user.id,
      trackId,
      fallback.plan,
      fallback.items
    );
    return NextResponse.json(
      { ...saved, provider: 'Planejador Estruturado Local', usedFallback: true },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao gerar cronograma.' },
      { status: 500 }
    );
  }
}
