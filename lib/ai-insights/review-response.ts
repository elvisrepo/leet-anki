import { z } from 'zod';
import { evidenceSchema, newInsightResultSchema, validateInsightResult, type InsightSnapshot } from './contracts';
import { normalizeReviewResponse } from './gemini-schema';
import { ReviewFeedbackError, schemaFailurePath } from './feedback-errors';
import { THOROUGH_RUBRIC_VERSION } from './rubric';

type Response = {
  text?: string;
  candidates?: readonly { finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; totalTokenCount?: number };
};
// Accept only this recoverable defect at the provider boundary. Persisted
// findings still require evidence; malformed findings/references remain errors.
const providerFeedbackSchema = newInsightResultSchema.omit({ omittedFindings: true }).extend({
  findings: z.array(newInsightResultSchema.shape.findings.element.extend({
    evidence: z.array(evidenceSchema).max(8),
  })).max(10),
});
export function parseReviewResponse(response: Response, input: InsightSnapshot, imageIds: string[]) {
  const usage: Record<string, number> = {};
  const metadata = response.usageMetadata;
  for (const [key, value] of [['inputTokens', metadata?.promptTokenCount], ['outputTokens', metadata?.candidatesTokenCount], ['totalTokens', metadata?.totalTokenCount]] as const) {
    if (value !== undefined && Number.isSafeInteger(value) && value >= 0) usage[key] = value;
  }
  const fail = (message: string): never => { throw new ReviewFeedbackError(message + ' No automatic retry was made.', usage); };
  const finish = response.candidates?.[0]?.finishReason;
  if (finish === 'MAX_TOKENS') return fail('Gemini stopped at the output-token limit before completing the detailed review.');
  if (response.promptFeedback?.blockReason && response.promptFeedback.blockReason !== 'BLOCKED_REASON_UNSPECIFIED') return fail('Gemini blocked the review request instead of returning feedback.');
  if (finish && finish !== 'STOP') return fail(`Gemini stopped the review without completing it (${finish.replace(/[^A-Z_]/g, '').slice(0, 50) || 'unknown reason'}).`);
  const text = response.text?.trim();
  if (!text) return fail('Gemini returned an empty review.');
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { return fail('Gemini returned incomplete or invalid review JSON.'); }
  try {
    const feedback = providerFeedbackSchema.parse(normalizeReviewResponse(value));
    const findings = feedback.rubric.version === THOROUGH_RUBRIC_VERSION ? feedback.findings : feedback.findings.filter((finding) => finding.evidence.length > 0);
    const omittedFindings = feedback.findings.length - findings.length;
    const result = validateInsightResult({ ...feedback, findings, ...(omittedFindings ? { omittedFindings } : {}) }, input, imageIds);
    return { result, usage };
  } catch (error) {
    if (error instanceof z.ZodError) return fail(`Gemini feedback did not match the review schema: ${schemaFailurePath(error.issues)}.`);
    if (error instanceof Error && /^(Rubric must|Rubric score|Criterion assessment|Overall score|Invalid code evidence|Invalid sketch evidence|Invalid image evidence|Missing evidence|Rubric assessment)/.test(error.message)) return fail(`Gemini feedback failed evidence/scoring validation: ${error.message}.`);
    return fail('Gemini feedback could not be validated.');
  }
}
