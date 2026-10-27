import { z } from 'zod';

export const MISTAKE_CATEGORIES = {
  edge_case: 'Missed edge case', complexity: 'Complexity', approach: 'Approach',
  implementation: 'Implementation', testing: 'Testing', explanation: 'Explanation',
} as const;
export const mistakeCategory = z.enum(['edge_case', 'complexity', 'approach', 'implementation', 'testing', 'explanation']);
export const mistakeInput = z.object({
  id: z.uuid(), problemId: z.number().int().positive(), attemptId: z.number().int().positive().nullable(),
  category: mistakeCategory, description: z.string().trim().min(1).max(2000),
  followUp: z.string().trim().min(1).max(2000),
  noteId: z.string().min(1).max(80).nullable(), practiceProblemId: z.number().int().positive().nullable(),
  source: z.enum(['manual', 'ai']),
});
export type MistakeInput = z.infer<typeof mistakeInput>;
export interface Mistake extends MistakeInput {
  problemTitle: string; problemSlug: string; track: string;
  noteTitle: string | null; practiceTitle: string | null; practiceSlug: string | null; practiceTrack: string | null;
  createdAt: string; resolvedAt: string | null;
}
export const mistakeBackupRow = mistakeInput.omit({ problemId: true, attemptId: true, practiceProblemId: true }).extend({
  problemSlug: z.string().min(1), attemptIndex: z.number().int().min(0).nullable(), practiceProblemSlug: z.string().min(1).nullable(),
  createdAt: z.iso.datetime({ offset: true }), resolvedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type MistakeBackup = z.infer<typeof mistakeBackupRow>;
