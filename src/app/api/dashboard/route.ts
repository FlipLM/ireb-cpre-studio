import { NextRequest, NextResponse } from 'next/server';
import { cloudGetDashboardAnalytics } from '@/lib/cloud-store';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const trackId = searchParams.get('trackId');
    const data = await cloudGetDashboardAnalytics(supabase, trackId);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao carregar visão geral.' },
      { status: 500 }
    );
  }
}
