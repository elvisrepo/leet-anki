export const LEGACY_RUBRIC_VERSION = 'tih-artifacts-v1';
export const REVIEW_RUBRIC_VERSION = 'tih-scored-v2';
export const THOROUGH_RUBRIC_VERSION = 'tih-thorough-v3';
export const REVIEW_RUBRIC_URL = 'https://www.techinterviewhandbook.org/coding-interview-rubrics/';
export const REVIEW_DIMENSIONS = [
  { key: 'communication', title: 'Communication' },
  { key: 'problemSolving', title: 'Problem solving' },
  { key: 'technicalCompetency', title: 'Technical competency' },
  { key: 'testing', title: 'Testing' },
] as const;
export const RUBRIC_ASSESSMENTS = {
  strong: 'Strong evidence', mixed: 'Mixed evidence', needs_work: 'Needs work', not_assessable: 'Not assessable',
};
export const SCORE_BANDS = { 1: 'Strong no hire', 2: 'No hire', 3: 'Hire', 4: 'Strong hire' } as const;
export const CRITERION_STATUSES = { met: 'Met', partially_met: 'Partially met', not_met: 'Not met', not_observable: 'Not observable' } as const;
export const RUBRIC_CRITERIA = {
  communication: [
    { id: 'clarifications', title: 'Appropriate clarifying questions', level: 'basic' },
    { id: 'approach_rationale', title: 'Approach, rationale and trade-offs', level: 'basic' },
    { id: 'continuous_communication', title: 'Communication throughout coding', level: 'basic' },
    { id: 'organized_explanation', title: 'Organized, succinct and clear explanation', level: 'basic' },
  ],
  problemSolving: [
    { id: 'understanding', title: 'Problem understanding and clarifications', level: 'basic' },
    { id: 'systematic_approach', title: 'Systematic and logical approach', level: 'basic' },
    { id: 'optimization', title: 'Optimized solution', level: 'basic' },
    { id: 'complexity_analysis', title: 'Accurate time and space complexity', level: 'basic' },
    { id: 'independence', title: 'No major interviewer hints required', level: 'basic' },
    { id: 'multiple_solutions', title: 'Multiple solutions', level: 'advanced' },
    { id: 'tradeoffs', title: 'Correct trade-offs and approach selection', level: 'advanced' },
    { id: 'followups', title: 'Follow-up problems and extensions', level: 'advanced' },
  ],
  technicalCompetency: [
    { id: 'correct_implementation', title: 'Working implementation with minimal bugs', level: 'basic' },
    { id: 'clean_code', title: 'Straightforward code, DRY and proper abstractions', level: 'basic' },
    { id: 'coding_style', title: 'Indentation, spacing and naming', level: 'basic' },
    { id: 'coding_approaches', title: 'Comparison of coding approaches', level: 'advanced' },
    { id: 'language_knowledge', title: 'Language constructs and paradigms', level: 'advanced' },
  ],
  testing: [
    { id: 'typical_cases', title: 'Typical test cases', level: 'basic' },
    { id: 'corner_cases', title: 'Corner cases', level: 'basic' },
    { id: 'self_correction', title: 'Identification and self-correction of bugs', level: 'basic' },
    { id: 'systematic_verification', title: 'Systematic verification and state walkthroughs', level: 'basic' },
  ],
} as const;
export type RubricDimensionKey = keyof typeof RUBRIC_CRITERIA;
export function rubricScoreTotal(rubric: Record<RubricDimensionKey, { score: number | null }>) {
  const scores = REVIEW_DIMENSIONS.map(({ key }) => rubric[key].score).filter((score): score is number => score !== null);
  return { total: scores.reduce((sum, score) => sum + score, 0), maximum: scores.length * 4, assessed: scores.length };
}
