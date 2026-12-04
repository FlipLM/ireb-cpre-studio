import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildGenericFallbackPlan,
  buildIreb30DayBlueprint,
} from '@/lib/planner/ireb-cpre-blueprint';
import { DEFAULT_TOPICS } from '@/lib/taxonomy';

describe('Cronograma & Planejamento META (IREB CPRE-FL + Trilhas Futuras)', () => {
  it('gera exatamente 30 dias sequenciais de 2026-12-04 a 2027-01-02 com conteúdo didático, vídeos e referências válidas', () => {
    const bp = buildIreb30DayBlueprint('2026-12-04');
    expect(bp.plan.startDate).toBe('2026-12-04');
    expect(bp.plan.targetDate).toBe('2027-01-02');
    expect(bp.items).toHaveLength(30);
    expect(bp.items[0].scheduledDate).toBe('2026-12-04');
    expect(bp.items[29].scheduledDate).toBe('2027-01-02');

    const allowedTopicIds = new Set(DEFAULT_TOPICS.map((t) => t.id));

    for (let i = 0; i < bp.items.length; i++) {
      const item = bp.items[i];
      expect(item.dayNumber).toBe(i + 1);
      expect(item.explanationMd.trim().length).toBeGreaterThan(400);
      expect(item.videos.length).toBeGreaterThan(0);
      for (const v of item.videos) {
        expect(v.url).toMatch(/^https:\/\//);
      }
      expect(item.references.length).toBeGreaterThan(0);
      expect(item.checklist.length).toBeGreaterThanOrEqual(4);
      if (item.topicId !== null) {
        expect(allowedTopicIds.has(item.topicId)).toBe(true);
      }
    }
  });

  it('garante que todos os PDFs referenciados pelo plano existem fisicamente em public/', () => {
    const bp = buildIreb30DayBlueprint('2026-12-04');
    const uniquePdfs = Array.from(
      new Set(bp.items.map((it) => it.pdfUrl).filter((u): u is string => Boolean(u)))
    );
    expect(uniquePdfs.length).toBeGreaterThanOrEqual(10);

    for (const relUrl of uniquePdfs) {
      const diskPath = path.join(process.cwd(), 'public', relUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
      expect(fs.statSync(diskPath).size).toBeGreaterThan(20_000);
    }
  });

  it('gera cronograma genérico estruturado para futuras certificações e concursos públicos', () => {
    const generic = buildGenericFallbackPlan({
      trackTitle: 'Concurso TRF Analista TI',
      trackCategory: 'concurso',
      startDate: '2027-02-01',
      durationDays: 14,
      dailyMinutes: 120,
      topics: [
        { id: 'portugues', name: 'Língua Portuguesa', description: 'Interpretação e sintaxe' },
        { id: 'eng-soft', name: 'Engenharia de Software', description: 'Requisitos e arquitetura' },
      ],
      focusNotes: 'Priorizar banca FCC',
    });

    expect(generic.plan.startDate).toBe('2027-02-01');
    expect(generic.plan.targetDate).toBe('2027-02-14');
    expect(generic.items).toHaveLength(14);
    expect(generic.items[6].practiceMode).toBe('mock_exam');
    expect(generic.items[13].practiceMode).toBe('mock_exam');
    expect(generic.items[0].videos[0].url).toContain('youtube.com/results?search_query=');
  });
});
