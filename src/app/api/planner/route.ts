import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createEmptyPlanForTrack,
  createPlanItem,
  getPlannerData,
  reseedIrebPlan,
} from '@/lib/planner/store';
import { createPlannerItemSchema } from '@/lib/planner/types';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const postActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('create_item'),
    item: createPlannerItemSchema,
  }),
  z.object({
    action: z.literal('reseed_ireb'),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
  z.object({
    action: z.literal('create_empty_plan'),
    trackId: z.string().trim().min(1).max(80),
    trackTitle: z.string().trim().min(1).max(120),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    dailyMinutes: z.number().int().min(30).max(360).default(90),
  }),
]);

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const rawTrackId = searchParams.get('trackId')?.trim();
    const trackId = !rawTrackId || rawTrackId === 'all' ? 'ireb-cpre-fl' : rawTrackId;

    const payload = await getPlannerData(supabase, user.id, trackId);
    return NextResponse.json(payload);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao carregar cronograma.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const raw = await request.json();
    const parsed = postActionSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Requisição inválida para o cronograma.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    if (parsed.data.action === 'create_item') {
      const created = await createPlanItem(supabase, user.id, parsed.data.item);
      return NextResponse.json({ item: created }, { status: 201 });
    }

    if (parsed.data.action === 'reseed_ireb') {
      const created = await reseedIrebPlan(supabase, user.id, parsed.data.startDate);
      return NextResponse.json(created, { status: 201 });
    }

    const plan = await createEmptyPlanForTrack(
      supabase,
      user.id,
      parsed.data.trackId,
      parsed.data.trackTitle,
      parsed.data.startDate,
      parsed.data.dailyMinutes
    );
    return NextResponse.json({ plan, items: [] }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao processar ação no cronograma.' },
      { status: 400 }
    );
  }
}
