import { describe, expect, it } from 'vitest';
import { buildInsightSource } from '../lib/ai-insights/source';
import { REVIEW_DIMENSIONS } from '../lib/ai-insights/rubric';
import { geminiReviewJsonSchema } from '../lib/ai-insights/gemini-schema';
import { parseReviewResponse } from '../lib/ai-insights/review-response';
import { ReviewFeedbackError } from '../lib/ai-insights/feedback-errors';
import { safeProviderError } from '../lib/ai-insights/gemini';
import { scoredRubric, thoroughRubric } from './ai-insights-fixtures';
import { insightResultSchema, validateInsightResult } from '../lib/ai-insights/contracts';

const { input } = buildInsightSource({ title: 'Duplicate', slug: 'duplicate', statement: 'Check duplicates.', code: '# Use a set\ndef solve(nums):\n    return len(nums) != len(set(nums))', scene: null, durationSeconds: 120 });
function canonical() { return { summary: 'Review', rubric: scoredRubric(), strengths: [], findings: [], complexity: { claimedTime: 'Not stated', claimedSpace: 'Not stated', assessedTime: 'O(n)', assessedSpace: 'O(n)', reasoning: 'Hash set.' }, nextActions: [], limitations: [] }; }
function keyed() {
  const value = canonical();
  const rubric: Record<string, unknown> = { ...value.rubric };
  for (const { key } of REVIEW_DIMENSIONS) rubric[key] = { ...value.rubric[key], criteria: Object.fromEntries(value.rubric[key].criteria.map(({ id, ...criterion }) => [id, criterion])) };
  return { ...value, rubric };
}
describe('reliable scored review responses', () => {
  it('requests four thorough dimension explanations without the mandatory criterion checklist', () => {
    const properties = geminiReviewJsonSchema.properties as Record<string, { properties: Record<string, { properties: Record<string, unknown> }> }>;
    for (const { key } of REVIEW_DIMENSIONS) {
      const dimension = properties.rubric.properties[key];
      expect(dimension.properties).not.toHaveProperty('criteria');
      expect(Object.keys(dimension.properties)).toEqual(['score', 'explanation', 'nextBand', 'missingSignals', 'evidence']);
    }
    // Regression: fixed objects repeat deeply nested evidence schemas 21 times
    // and are rejected by the provider despite passing local shape tests.
    expect(JSON.stringify(geminiReviewJsonSchema).length).toBeLessThan(12_000);
    expect(properties).not.toHaveProperty('omittedFindings');
  });
  it('retains thorough reviews with scores, prose analysis, and optional source references', () => {
    const finding = { category: 'clarity', priority: 'low', observation: 'Explain the choice.', reasoning: 'The algorithm deserves a written rationale.', suggestedAction: 'Add a comment.', evidence: [] };
    const value = { ...canonical(), rubric: thoroughRubric(), findings: [finding] };
    const parsed = parseReviewResponse({ text: JSON.stringify(value), usageMetadata: { totalTokenCount: 10749 } }, input, []);
    expect(parsed.result).toEqual(value);
    expect(parsed.usage.totalTokens).toBe(10749);
    expect(insightResultSchema.parse(JSON.parse(JSON.stringify(parsed.result)))).toEqual(value);
    expect(() => parseReviewResponse({ text: JSON.stringify({ ...value, rubric: { ...value.rubric, testing: undefined } }) }, input, [])).toThrow();
    expect(() => parseReviewResponse({ text: JSON.stringify({ ...value, findings: [{ ...finding, evidence: [{ startLine: 1, endLine: 99, elementIds: [], cropId: null }] }] }) }, input, [])).toThrow('Invalid code evidence');
  });
  it('converts keyed responses to the existing saved format without changing feedback or scores', () => {
    const parsed = parseReviewResponse({ text: JSON.stringify(keyed()), candidates: [{ finishReason: 'STOP' }] }, input, []);
    expect(parsed.result).toEqual(canonical());
    expect(parseReviewResponse({ text: JSON.stringify(canonical()) }, input, []).result).toEqual(canonical());
  });
  it('reuses only explicit criterion evidence for an empty redundant dimension reference list', () => {
    const value = canonical(); value.rubric.communication.evidence = [];
    const parsed = parseReviewResponse({ text: JSON.stringify(value) }, input, []);
    expect(parsed.result.rubric?.communication.evidence).toEqual(value.rubric.communication.criteria[0].evidence);
    value.rubric.communication.criteria[0].evidence[0].endLine = 99;
    expect(() => parseReviewResponse({ text: JSON.stringify(value) }, input, [])).toThrow('Invalid code evidence');
  });
  it('omits only unsupported optional findings and retains the review, scores, usage and a saved warning', () => {
    const finding = { category: 'clarity', priority: 'low', observation: 'Explain the choice.', reasoning: 'Document rationale.', suggestedAction: 'Add a comment.', evidence: [{ startLine: 1, endLine: 1, elementIds: [], cropId: null }] };
    const value = { ...canonical(), findings: [{ ...finding, evidence: [] }, finding], omittedFindings: 9 };
    const parsed = parseReviewResponse({ text: JSON.stringify(value), usageMetadata: { totalTokenCount: 10523 } }, input, []);
    expect(parsed.result.findings).toEqual([finding]);
    expect(parsed.result.rubric).toEqual(value.rubric);
    expect(parsed.result.omittedFindings).toBe(1); // App-owned; ignore the model's count.
    expect(parsed.usage.totalTokens).toBe(10523);
    expect(insightResultSchema.parse(JSON.parse(JSON.stringify(parsed.result)))).toEqual(parsed.result);
    expect(() => validateInsightResult(value, input, [])).toThrow(); // Earlier versions still need evidence.
    const allUnsupported = parseReviewResponse({ text: JSON.stringify({ ...canonical(), findings: [{ ...finding, evidence: [] }] }) }, input, []);
    expect(allUnsupported.result.findings).toEqual([]);
    expect(allUnsupported.result.omittedFindings).toBe(1);
    const supported = parseReviewResponse({ text: JSON.stringify({ ...canonical(), findings: [finding], omittedFindings: 9 }) }, input, []);
    expect(supported.result.omittedFindings).toBeUndefined();
  });
  it('still rejects malformed findings and fabricated or empty evidence targets', () => {
    const finding = { category: 'clarity', priority: 'low', observation: 'Explain the choice.', reasoning: 'Document rationale.', suggestedAction: 'Add a comment.', evidence: [] };
    for (const evidence of [
      [{ startLine: 1, endLine: 99, elementIds: [], cropId: null }],
      [{ startLine: null, endLine: null, elementIds: ['invented'], cropId: null }],
      [{ startLine: null, endLine: null, elementIds: [], cropId: 'invented' }],
      [{ startLine: null, endLine: null, elementIds: [], cropId: null }],
      null,
    ]) expect(() => parseReviewResponse({ text: JSON.stringify({ ...canonical(), findings: [{ ...finding, evidence }] }) }, input, [])).toThrow();
    expect(() => parseReviewResponse({ text: JSON.stringify({ ...canonical(), findings: [{ ...finding, category: 'invented' }] }) }, input, [])).toThrow();
    expect(() => parseReviewResponse({ text: JSON.stringify({ ...canonical(), findings: [{ ...finding, evidence: undefined }] }) }, input, [])).toThrow();
  });
  it('reports schema and evidence failures precisely without exposing raw model/source content', () => {
    const bad = { ...canonical(), summary: { secret: 'PRIVATE_PROVIDER_OR_CODE_TEXT' } };
    try { parseReviewResponse({ text: JSON.stringify(bad), usageMetadata: { totalTokenCount: 123 } }, input, []); throw Error('Expected rejection'); }
    catch (error) {
      expect(error).toBeInstanceOf(ReviewFeedbackError);
      expect(safeProviderError(error)).toContain('summary (invalid_type)');
      expect(safeProviderError(error)).not.toContain('PRIVATE_PROVIDER_OR_CODE_TEXT');
      expect((error as ReviewFeedbackError).usage.totalTokens).toBe(123);
    }
    const missing = keyed(); delete (missing.rubric.communication as { criteria: Record<string, unknown> }).criteria.clarifications;
    expect(() => parseReviewResponse({ text: JSON.stringify(missing) }, input, [])).toThrow('every criterion exactly once (communication)');
    const duplicated = canonical(); duplicated.rubric.communication.criteria[1] = duplicated.rubric.communication.criteria[0];
    expect(() => parseReviewResponse({ text: JSON.stringify(duplicated) }, input, [])).toThrow('every criterion exactly once (communication)');
    const omitted = canonical(); omitted.rubric.testing.criteria.pop();
    expect(() => parseReviewResponse({ text: JSON.stringify(omitted) }, input, [])).toThrow('every criterion exactly once (testing)');
    const invalid = canonical(); invalid.rubric.communication.criteria[0].evidence = [];
    expect(() => parseReviewResponse({ text: JSON.stringify(invalid) }, input, [])).toThrow('communication.clarifications');
  });
  it('distinguishes token cutoff, blocking, empty output and invalid JSON without retrying', () => {
    for (const [response, message] of [
      [{ text: '{"rubric":', candidates: [{ finishReason: 'MAX_TOKENS' }] }, 'output-token limit'],
      [{ promptFeedback: { blockReason: 'SAFETY' } }, 'blocked'],
      [{ candidates: [{ finishReason: 'RECITATION' }] }, 'RECITATION'],
      [{ text: '' }, 'empty review'],
      [{ text: 'private invalid JSON' }, 'invalid review JSON'],
    ] as const) expect(() => parseReviewResponse(response, input, [])).toThrow(message);
    try { parseReviewResponse({ candidates: [{ finishReason: 'MAX_TOKENS' }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20, totalTokenCount: 30 } }, input, []); }
    catch (error) { expect((error as ReviewFeedbackError).usage).toEqual({inputTokens:10,outputTokens:20,totalTokens:30}); }
  });
});
