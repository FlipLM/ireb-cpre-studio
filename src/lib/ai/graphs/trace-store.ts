import type { SupabaseClient } from '@supabase/supabase-js';
import type { AgentGraphRunRecord, GraphTraceStep } from '@/types/domain';

export async function recordGraphRun(
  supabase: SupabaseClient | null | undefined,
  userId: string | null | undefined,
  params: {
    trackId?: string | null;
    graphName: string;
    threadId: string;
    inputSummary: string;
    traceSteps: GraphTraceStep[];
    providerUsed?: string | null;
    status?: string;
    durationMs: number;
  }
): Promise<void> {
  if (!supabase || !userId) return;
  try {
    await supabase.from('agent_graph_runs').insert({
      user_id: userId,
      track_id: params.trackId ?? null,
      graph_name: params.graphName,
      thread_id: params.threadId,
      input_summary: params.inputSummary.slice(0, 300),
      trace_steps: params.traceSteps,
      provider_used: params.providerUsed ?? null,
      status: params.status ?? 'completed',
      duration_ms: Math.max(0, Math.round(params.durationMs)),
    });
  } catch {
    // Observabilidade nunca deve interromper a resposta principal ao usuário
  }
}

export async function listGraphRuns(
  supabase: SupabaseClient,
  limit = 30
): Promise<AgentGraphRunRecord[]> {
  try {
    const { data, error } = await supabase
      .from('agent_graph_runs')
      .select('id, track_id, graph_name, thread_id, input_summary, trace_steps, provider_used, status, duration_ms, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error || !data) return [];

    return data.map((row) => ({
      id: String(row.id),
      trackId: row.track_id ? String(row.track_id) : null,
      graphName: String(row.graph_name),
      threadId: String(row.thread_id),
      inputSummary: String(row.input_summary),
      traceSteps: Array.isArray(row.trace_steps) ? (row.trace_steps as GraphTraceStep[]) : [],
      providerUsed: row.provider_used ? String(row.provider_used) : null,
      status: String(row.status),
      durationMs: Number(row.duration_ms ?? 0),
      createdAt: String(row.created_at),
    }));
  } catch {
    return [];
  }
}
