import type { Outcome } from '@/lib/db/schema';

export interface AttemptSnapshotSummary {
  id: number;
  studyDate: string;
  attemptedAt: string;
  outcome: Outcome;
  hasCode: boolean;
  hasScene: boolean;
}
