import type { ScoredReviewRubric, InsightResult } from '../lib/ai-insights/contracts';
import { REVIEW_RUBRIC_VERSION, THOROUGH_RUBRIC_VERSION, REVIEW_DIMENSIONS, RUBRIC_CRITERIA } from '../lib/ai-insights/rubric';

export function scoredRubric(): ScoredReviewRubric {
  const reference = { startLine: 1, endLine: 3, elementIds: [], cropId: null };
  const dimensions = Object.fromEntries(REVIEW_DIMENSIONS.map(({ key }) => [key, {
    score: key === 'testing' ? null : key === 'technicalCompetency' ? 4 : 3,
    explanation: key === 'testing' ? 'No testing artifacts were saved; actual testing behavior cannot be inferred.' : 'The saved implementation demonstrates the basic signals. The chosen band follows the documented approach and code quality; additional trade-off discussion would strengthen this assessment.',
    criteria: RUBRIC_CRITERIA[key].map((criterion) => ({ id: criterion.id, status: key === 'testing' ? 'not_observable' : 'met', explanation: key === 'testing' ? 'No saved test or walkthrough provides evidence for this signal.' : 'This fixture cites the saved implementation as evidence for the criterion.', evidence: key === 'testing' ? [] : [reference] })),
    nextBand: key === 'testing' ? 'Save representative tests, corner cases and a walkthrough.' : 'Explain alternatives and their trade-offs with a worked example.',
    missingSignals: ['No live interview process is available.'], evidence: key === 'testing' ? [] : [reference],
  }]));
  return { version: REVIEW_RUBRIC_VERSION, overall: { score: 3, explanation: 'Hire as a practice assessment of the submitted artifacts; missing testing and interaction evidence limits confidence. This is a holistic judgment rather than an automatic average.', confidence: 'medium', missingEvidence: ['No saved testing or spoken communication.'] }, ...dimensions } as ScoredReviewRubric;
}

export function thoroughRubric(): Extract<NonNullable<InsightResult['rubric']>, { version: typeof THOROUGH_RUBRIC_VERSION }> {
  const old = scoredRubric();
  const dimension = (key: typeof REVIEW_DIMENSIONS[number]['key']) => ({ score: old[key].score, explanation: old[key].explanation, nextBand: old[key].nextBand, missingSignals: old[key].missingSignals, evidence: [] });
  return { version: THOROUGH_RUBRIC_VERSION, overall: old.overall, communication: dimension('communication'), problemSolving: dimension('problemSolving'), technicalCompetency: dimension('technicalCompetency'), testing: dimension('testing') };
}
