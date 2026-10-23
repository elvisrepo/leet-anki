import type { Outcome } from '@/lib/db/schema';
import type { DesignReview } from '@/lib/design';

export interface AttemptSnapshotSummary {
  id: number;
  studyDate: string;
  attemptedAt: string;
  outcome: Outcome;
  hasCode: boolean;
  hasScene: boolean;
}

export interface DesignAttemptSummary {
  id: number;
  studyDate: string;
  attemptedAt: string;
  outcome: Outcome;
  durationSeconds: number | null;
  notes: string | null;
  hasScene: boolean;
  designReview: DesignReview | null;
}
