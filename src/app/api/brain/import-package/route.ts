import { NextResponse } from 'next/server';
import {
  loadCprePackageImportReport,
  syncCprePackageIncrementalToSupabase,
} from '@/lib/ai/langchain/cpre-package-loader';
import { getAuthenticatedSupabase } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const importReport = loadCprePackageImportReport();
    const { data: registryRows, error } = await supabase
      .from('rag_source_registry')
      .select('retrieval_scope, rag_ingest, review_status')
      .eq('user_id', user.id)
      .eq('track_id', 'ireb-cpre-fl');

    const registryCounts: Record<string, number> = {};
    if (!error && Array.isArray(registryRows)) {
      for (const r of registryRows) {
        const key = `${String(r.retrieval_scope)}:${Boolean(r.rag_ingest)}:${String(r.review_status)}`;
        registryCounts[key] = (registryCounts[key] ?? 0) + 1;
      }
    }

    return NextResponse.json({
      importReport,
      registryTotal: Array.isArray(registryRows) ? registryRows.length : 0,
      registryCounts,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao consultar pacote RAG CPRE-FL.' },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const { supabase, user } = await getAuthenticatedSupabase();
    if (!user) return NextResponse.json({ error: 'Não autenticado.' }, { status: 401 });

    const syncReport = await syncCprePackageIncrementalToSupabase(supabase, user.id);
    const importReport = loadCprePackageImportReport();

    return NextResponse.json({
      importReport,
      syncReport,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro na sincronização incremental do pacote RAG.' },
      { status: 500 }
    );
  }
}
