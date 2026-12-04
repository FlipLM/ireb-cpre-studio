import type {
  PlannerPracticeMode,
  PlannerPriority,
  PlannerStatus,
  StudyPlanItem,
} from '@/lib/planner/types';

export const STATUS_META: Record<
  PlannerStatus,
  { label: string; shortLabel: string; badgeClass: string; columnAccent: string }
> = {
  todo: {
    label: 'A Fazer',
    shortLabel: 'A Fazer',
    badgeClass: 'bg-zinc-100 text-zinc-700 border-zinc-200',
    columnAccent: 'border-t-zinc-400',
  },
  in_progress: {
    label: 'Em Andamento',
    shortLabel: 'Estudando',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    columnAccent: 'border-t-indigo-500',
  },
  review: {
    label: 'Em Revisão',
    shortLabel: 'Revisão',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    columnAccent: 'border-t-amber-500',
  },
  done: {
    label: 'Concluído',
    shortLabel: 'Concluído',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    columnAccent: 'border-t-emerald-500',
  },
};

export const PRIORITY_META: Record<
  PlannerPriority,
  { label: string; badgeClass: string; dotClass: string }
> = {
  critical: {
    label: 'Crítico',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    dotClass: 'bg-rose-500',
  },
  high: {
    label: 'Alta',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dotClass: 'bg-amber-500',
  },
  normal: {
    label: 'Normal',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotClass: 'bg-sky-500',
  },
  light: {
    label: 'Leve',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
};

export const PRACTICE_MODE_LABELS: Record<PlannerPracticeMode, string> = {
  topic: 'Bateria por Tópico',
  mock_exam: 'Simulado Cronometrado',
  error_review: 'Cirurgia de Erros',
  official_pdf: 'Simulado Oficial PDF',
  light_review: 'Revisão Leve',
};

export function resolvePracticeTarget(item: StudyPlanItem): {
  href: string;
  label: string;
  external?: boolean;
} {
  if (item.practiceMode === 'mock_exam') {
    return {
      href: '/simulados',
      label: `Abrir Simulados (${item.targetQuestions || 45}q)`,
    };
  }
  if (item.practiceMode === 'official_pdf') {
    return {
      href: item.pdfUrl || '/study-guides/ireb-cpre-fl/ireb_practice_questions_pt_br_3.3.1.pdf',
      label: 'Abrir Simulado Oficial PDF',
      external: true,
    };
  }
  if (item.practiceMode === 'error_review') {
    if (item.topicId) {
      return {
        href: `/estudar?topic=${encodeURIComponent(item.topicId)}&filter=error_review`,
        label: `Refazer Erros do Tópico (${item.targetQuestions}q)`,
      };
    }
    return {
      href: '/revisao',
      label: 'Abrir Revisão de Erros',
    };
  }
  if (item.practiceMode === 'light_review') {
    return {
      href: '/estudar?filter=spaced',
      label: 'Abrir Revisão Espaçada',
    };
  }
  if (item.topicId) {
    return {
      href: `/estudar?topic=${encodeURIComponent(item.topicId)}`,
      label: `Praticar ${item.targetQuestions || 15} Questões do Tópico`,
    };
  }
  return {
    href: '/estudar',
    label: `Praticar ${item.targetQuestions || 15} Questões`,
  };
}

export function extractYouTubeEmbedUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}`;
      const list = u.searchParams.get('list');
      if (list) return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}`;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace(/^\//, '').trim();
      if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function formatDateShortBR(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export function formatDateFullBR(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getTodayIsoLocal(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // ignore
  }
  return new Date().toISOString().slice(0, 10);
}
