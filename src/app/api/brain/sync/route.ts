import { NextRequest, NextResponse } from 'next/server';
import { isLocalVaultAvailable, syncVaultBidirectional } from '@/lib/obsidian/vault-sync';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const status = isLocalVaultAvailable();
    return NextResponse.json({ status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao checar Vault Obsidian.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    let trackId: string | undefined;
    try {
      const body = (await request.json()) as { trackId?: string };
      trackId = body.trackId;
    } catch {
      // corpo vazio permitido
    }

    const report = await syncVaultBidirectional(supabase, user.id, { trackId });
    return NextResponse.json({ report });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro na sincronização Obsidian.' },
      { status: 500 }
    );
  }
}
