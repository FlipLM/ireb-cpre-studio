import { z } from 'zod';

export type PlannerStatus = 'todo' | 'in_progress' | 'review' | 'done';
export type PlannerPriority = 'critical' | 'high' | 'normal' | 'light';
export type PlannerPracticeMode =
  | 'topic'
  | 'mock_exam'
  | 'error_review'
  | 'official_pdf'
  | 'light_review';

export interface PlannerVideo {
  title: string;
  url: string;
  lang: 'PT-BR' | 'EN';
  duration?: string;
}

export interface PlannerReference {
  label: string;
  url: string;
  sourceType?: 'official' | 'academic' | 'pdf';
}

export interface PlannerChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface StudyPlan {
  id: string;
  userId: string;
  trackId: string;
  title: string;
  goalSummary: string;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  dailyMinutes: number;
  status: 'active' | 'paused' | 'completed' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface StudyPlanItem {
  id: string;
  planId: string;
  userId: string;
  trackId: string;
  dayNumber: number;
  weekNumber: number;
  scheduledDate: string; // YYYY-MM-DD
  unitLabel: string;
  title: string;
  objective: string;
  status: PlannerStatus;
  priority: PlannerPriority;
  estimatedMinutes: number;
  topicId: string | null;
  practiceMode: PlannerPracticeMode;
  targetQuestions: number;
  targetSecondsPerQ: number;
  explanationMd: string;
  pdfUrl: string | null;
  videos: PlannerVideo[];
  references: PlannerReference[];
  checklist: PlannerChecklistItem[];
  notes: string;
  sortOrder: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlannerLiveMetrics {
  todayAttempts: number;
  todayCorrect: number;
  todayAccuracy: number | null;
  todayAvgSec: number | null;
  overallAttempts: number;
  overallAccuracy: number | null;
  overallAvgSec: number | null;
  completedExamsCount: number;
  attemptsByDate: Record<string, { attempts: number; correct: number }>;
}

export interface PlannerPayload {
  plan: StudyPlan | null;
  items: StudyPlanItem[];
  liveMetrics: PlannerLiveMetrics;
}

export const plannerStatusSchema = z.enum(['todo', 'in_progress', 'review', 'done']);
export const plannerPrioritySchema = z.enum(['critical', 'high', 'normal', 'light']);
export const plannerPracticeModeSchema = z.enum([
  'topic',
  'mock_exam',
  'error_review',
  'official_pdf',
  'light_review',
]);

export const plannerVideoSchema = z.object({
  title: z.string().trim().min(1).max(160),
  url: z.string().trim().url(),
  lang: z.enum(['PT-BR', 'EN']).default('PT-BR'),
  duration: z.string().trim().max(40).optional(),
});

export const plannerReferenceSchema = z.object({
  label: z.string().trim().min(1).max(180),
  url: z.string().trim().min(1).max(500),
  sourceType: z.enum(['official', 'academic', 'pdf']).optional(),
});

export const plannerChecklistItemSchema = z.object({
  id: z.string().trim().min(1).max(60),
  text: z.string().trim().min(1).max(320),
  done: z.boolean(),
});

export const createPlannerItemSchema = z.object({
  trackId: z.string().trim().min(1).max(80),
  planId: z.string().uuid().optional(),
  dayNumber: z.number().int().min(1).max(365).optional(),
  weekNumber: z.number().int().min(1).max(52).optional(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  unitLabel: z.string().trim().max(80).default('Personalizado'),
  title: z.string().trim().min(2).max(160),
  objective: z.string().trim().max(1000).default(''),
  status: plannerStatusSchema.default('todo'),
  priority: plannerPrioritySchema.default('normal'),
  estimatedMinutes: z.number().int().min(10).max(480).default(90),
  topicId: z.string().trim().max(80).nullable().optional(),
  practiceMode: plannerPracticeModeSchema.default('topic'),
  targetQuestions: z.number().int().min(0).max(200).default(15),
  targetSecondsPerQ: z.number().int().min(20).max(600).default(100),
  explanationMd: z.string().max(40000).default(''),
  pdfUrl: z.string().trim().max(300).nullable().optional(),
  videos: z.array(plannerVideoSchema).max(12).default([]),
  references: z.array(plannerReferenceSchema).max(12).default([]),
  checklist: z.array(plannerChecklistItemSchema).max(20).default([]),
  notes: z.string().max(10000).default(''),
});

export const updatePlannerItemSchema = z.object({
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  dayNumber: z.number().int().min(1).max(365).optional(),
  weekNumber: z.number().int().min(1).max(52).optional(),
  unitLabel: z.string().trim().max(80).optional(),
  title: z.string().trim().min(2).max(160).optional(),
  objective: z.string().trim().max(1000).optional(),
  status: plannerStatusSchema.optional(),
  priority: plannerPrioritySchema.optional(),
  estimatedMinutes: z.number().int().min(10).max(480).optional(),
  topicId: z.string().trim().max(80).nullable().optional(),
  practiceMode: plannerPracticeModeSchema.optional(),
  targetQuestions: z.number().int().min(0).max(200).optional(),
  targetSecondsPerQ: z.number().int().min(20).max(600).optional(),
  explanationMd: z.string().max(40000).optional(),
  pdfUrl: z.string().trim().max(300).nullable().optional(),
  videos: z.array(plannerVideoSchema).max(12).optional(),
  references: z.array(plannerReferenceSchema).max(12).optional(),
  checklist: z.array(plannerChecklistItemSchema).max(20).optional(),
  notes: z.string().max(10000).optional(),
  sortOrder: z.number().int().min(0).max(10000).optional(),
});

export const generatePlannerSchema = z.object({
  trackId: z.string().trim().min(1).max(80),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  durationDays: z.number().int().min(7).max(60).default(30),
  dailyMinutes: z.number().int().min(30).max(360).default(90),
  focusNotes: z.string().trim().max(1000).default(''),
});
