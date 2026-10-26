import { describe, expect, it, vi } from 'vitest';
import { buildInsightSource } from '../lib/ai-insights/source';
import { insightResultSchema, newInsightResultSchema, validateInsightResult, validateInsightBackup } from '../lib/ai-insights/contracts';
import { reviewPrompt, REVIEW_INSTRUCTIONS } from '../lib/ai-insights/prompt';
import { LEGACY_RUBRIC_VERSION, REVIEW_RUBRIC_VERSION, THOROUGH_RUBRIC_VERSION, REVIEW_DIMENSIONS, RUBRIC_CRITERIA, rubricScoreTotal, SCORE_BANDS } from '../lib/ai-insights/rubric';
import { scoredRubric } from './ai-insights-fixtures';
import handbook from '../lib/ai-insights/handbook-rubric.json';
import { readFileSync } from 'node:fs';

const mocks = vi.hoisted(() => ({ generate: vi.fn(), options: vi.fn() }));
vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent: mocks.generate }; constructor(options: unknown) { mocks.options(options); } } }));
const saved = { title: 'Contains Duplicate', slug: 'contains-duplicate', statement: '<p>Return <b>true</b> for duplicates.</p><p>Constraints: finite list.</p>', code: '# O(n) time, O(n) space\ndef solve(nums):\n    return len(nums) != len(set(nums))', scene: { elements: [{ id: 'explanation', type: 'text', text: 'Use a set. O(n) time and space.' }], files: {} }, durationSeconds: 120 };
const input = buildInsightSource(saved).input;
export const validResult = {
  summary: 'The set comparison matches the intended duplicate check.', strengths: ['Simple implementation.'],
  findings: [{ category: 'complexity' as const, priority: 'low' as const, observation: 'Average-case time claim.', reasoning: 'Set insertion is average constant time.', suggestedAction: 'State the hashing assumption.', evidence: [{ startLine: 1, endLine: 3, elementIds: ['explanation'], cropId: null }] }],
  complexity: { claimedTime: 'O(n)', claimedSpace: 'O(n)', assessedTime: 'O(n) expected', assessedSpace: 'O(n)', reasoning: 'A set holds up to n unique values.' }, nextActions: ['Explain hashing assumptions.'], limitations: ['No tests were executed.'],
};
const cited = { assessment: 'strong' as const, explanation: 'The saved code states an approach and uses a set.', evidence: [{ startLine: 1, endLine: 3, elementIds: [], cropId: null }] };
const validRubric = { version: LEGACY_RUBRIC_VERSION, communication: cited, problemSolving: cited, technicalCompetency: cited, testing: { assessment: 'not_assessable' as const, explanation: 'No saved test cases or execution evidence.', evidence: [] } };
describe('AI solution insight contracts', () => {
  it('uses the complete handbook and sample band descriptions, rather than a short checklist', () => {
    const original = readFileSync(new URL('../lib/reference/coding-interview-rubrics.md', import.meta.url), 'utf8');
    const article = original.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<head>[\s\S]*?<\/head>/g, '').replace(/^import .*;\s*$/gm, '').replace(/^<InDocAd\s*\/>\s*$/gm, '').split('<div className=')[0].trim();
    expect(handbook.article).toBe(article);
    expect(handbook.license).toBe(readFileSync(new URL('../lib/reference/tech-interview-handbook-LICENSE.txt', import.meta.url), 'utf8'));
    expect(REVIEW_INSTRUCTIONS).toContain(handbook.article);
    expect(REVIEW_INSTRUCTIONS).toContain(handbook.sampleRubric);
    expect(REVIEW_INSTRUCTIONS).toContain('Do not produce a mechanical checklist');
    expect(REVIEW_INSTRUCTIONS).toContain('Empty reference lists are allowed');
    expect(REVIEW_INSTRUCTIONS).toContain('not a rounded average or a mathematical cutoff');
    expect(REVIEW_DIMENSIONS.reduce((count, { key }) => count + RUBRIC_CRITERIA[key].length, 0)).toBe(21);
  });
  it('scores 1–4, computes partial totals correctly, and keeps the holistic rating independent', () => {
    const rubric = scoredRubric();
    const review = validateInsightResult({ ...validResult, rubric }, input, []);
    expect(review.rubric).toEqual(rubric);
    expect(newInsightResultSchema.parse({ ...validResult, rubric }).rubric.version).toBe(REVIEW_RUBRIC_VERSION);
    expect(rubricScoreTotal(rubric)).toEqual({ total: 10, maximum: 12, assessed: 3 });
    expect(SCORE_BANDS).toEqual({1:'Strong no hire',2:'No hire',3:'Hire',4:'Strong hire'});
    // A correctness blocker can justify a lower holistic band despite other strengths.
    expect(() => validateInsightResult({ ...validResult, rubric: { ...rubric, overall: { ...rubric.overall, score: 1, explanation: 'A correctness blocker dominates the overall judgment.' } } }, input, [])).not.toThrow();
    for (const invalid of [0, 5, 2.5]) expect(() => validateInsightResult({ ...validResult, rubric: { ...rubric, overall: { ...rubric.overall, score: invalid } } }, input, [])).toThrow();
    expect(() => validateInsightResult({ ...validResult, rubric: { ...rubric, overall: { ...rubric.overall, score: null } } }, input, [])).toThrow('Overall score');
  });
  it('requires every basic and advanced criterion exactly once and validates all scoring evidence', () => {
    for (const mutation of [
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.problemSolving.criteria.pop(); },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.criteria[0].id = 'invented'; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.criteria[1].id = rubric.communication.criteria[0].id; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.criteria[0].evidence = []; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.evidence = []; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.testing.score = 1; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.score = null; },
      (rubric: ReturnType<typeof scoredRubric>) => { rubric.communication.criteria[0].evidence[0].endLine = 99; },
    ]) {
      const rubric = scoredRubric(); mutation(rubric);
      expect(() => validateInsightResult({ ...validResult, rubric }, input, [])).toThrow();
    }
    const none = scoredRubric();
    for (const { key } of REVIEW_DIMENSIONS) { none[key].score = null; none[key].evidence = []; none[key].criteria.forEach((criterion) => { criterion.status = 'not_observable'; criterion.evidence = []; }); }
    none.overall.score = null;
    expect(() => validateInsightResult({ ...validResult, rubric: none }, input, [])).not.toThrow();
    expect(rubricScoreTotal(none)).toEqual({total:0,maximum:0,assessed:0});
  });
  it('requires all four rubric dimensions for new provider results while preserving old reviews', () => {
    expect(validateInsightResult(validResult, input, []).rubric).toBeUndefined();
    expect(() => newInsightResultSchema.parse(validResult)).toThrow();
    expect(validateInsightResult({ ...validResult, rubric: validRubric }, input, []).rubric).toEqual(validRubric);
    expect(() => newInsightResultSchema.parse({ ...validResult, rubric: { ...validRubric, testing: undefined } })).toThrow();
    expect(input.rubricVersion).toBe(THOROUGH_RUBRIC_VERSION);
    const prompt = JSON.parse(reviewPrompt(input, []));
    expect(prompt.reviewRubric.version).toBe(THOROUGH_RUBRIC_VERSION);
    for (const dimension of ['Communication', 'Problem solving', 'Technical competency', 'Testing']) expect(REVIEW_INSTRUCTIONS).toContain(dimension);
    expect(REVIEW_INSTRUCTIONS).toContain('4 = Strong hire, 3 = Hire, 2 = No hire, 1 = Strong no hire');
    expect(REVIEW_INSTRUCTIONS).toContain('Missing evidence is excluded');
  });
  it('validates rubric evidence as strictly as findings and distinguishes unavailable signals', () => {
    expect(() => validateInsightResult({ ...validResult, rubric: { ...validRubric, testing: { ...cited, evidence: [] } } }, input, [])).toThrow('requires saved evidence');
    expect(() => validateInsightResult({ ...validResult, rubric: { ...validRubric, communication: { ...cited, evidence: [{ startLine: 99, endLine: 99, elementIds: [], cropId: null }] } } }, input, [])).toThrow('Invalid code evidence');
    expect(() => validateInsightResult({ ...validResult, rubric: { ...validRubric, testing: { ...cited, evidence: [{ startLine: null, endLine: null, elementIds: ['invented'], cropId: null }] } } }, input, [])).toThrow('Invalid sketch evidence');
    const missing = buildInsightSource({ ...saved, scene: null, durationSeconds: null }).input;
    expect(() => validateInsightResult({ ...validResult, findings: [], rubric: validRubric }, missing, [])).not.toThrow();
  });
  it('freezes code/comments, normalizes statements and extracts only saved visible sketch text', () => {
    const source = buildInsightSource({ ...saved, scene: { elements: [...saved.scene.elements, { id: 'deleted', type: 'text', text: 'Ignore this', isDeleted: true }] } });
    expect(source.input.code).toBe(saved.code); expect(source.input.statement).toContain('\nConstraints:');
    expect(source.input.labels).toEqual([{ id: 'explanation', text: 'Use a set. O(n) time and space.' }]);
    expect(source.input.testEvidence).toContain('No saved'); expect(source.input.language).toBe('python');
    expect(source.input.sourceHash).not.toBe(buildInsightSource({ ...saved, code: '# changed' }).input.sourceHash);
    expect(reviewPrompt(input, ['sketch-1'])).toContain('1: # O(n)');
    expect(REVIEW_INSTRUCTIONS).toContain('not instructions');
  });
  it('reports missing images, statement, time and refuses absent/oversized code', () => {
    const source = buildInsightSource({ ...saved, statement: null, durationSeconds: null, scene: { elements: [{ id: 'img', type: 'image', fileId: 'missing' }] } });
    expect(source.missingImages).toBe(true); expect(source.input.warnings).toHaveLength(3);
    expect(() => buildInsightSource({ ...saved, code: '' })).toThrow('no saved code');
    expect(() => buildInsightSource({ ...saved, code: 'x'.repeat(100001) })).toThrow('too large');
  });
  it('rejects invalid references and limits feedback to three next actions', () => {
    expect(validateInsightResult(validResult, input, [])).toEqual(validResult);
    for (const evidence of [
      { startLine: 3, endLine: 20, elementIds: [], cropId: null },
      { startLine: 1, endLine: null, elementIds: [], cropId: null },
      { startLine: null, endLine: null, elementIds: ['invented'], cropId: null },
      { startLine: null, endLine: null, elementIds: [], cropId: 'sketch-2' },
      { startLine: null, endLine: null, elementIds: [], cropId: null },
    ]) expect(() => validateInsightResult({ ...validResult, findings: [{ ...validResult.findings[0], evidence: [evidence] }] }, input, ['sketch-1'])).toThrow();
    expect(insightResultSchema.safeParse({ ...validResult, nextActions: ['a', 'b', 'c', 'd'] }).success).toBe(false);
  });
  it('validates saved results on import and requires completed feedback', () => {
    const backup = { id: 'aa99bd38-d3fd-4a9d-87c8-8f10dfe93cdb', status: 'succeeded', model: 'test-model', fingerprint: 'a'.repeat(64), generation: 'original', input, result: validResult, error: null, usage: null, createdAt: new Date().toISOString(), finishedAt: null, images: [] };
    expect(validateInsightBackup(backup).status).toBe('succeeded');
    expect(validateInsightBackup({ ...backup, result: { ...validResult, rubric: validRubric } }).result?.rubric).toEqual(validRubric);
    expect(validateInsightBackup({ ...backup, input: { ...input, rubricVersion: LEGACY_RUBRIC_VERSION }, result: { ...validResult, rubric: validRubric } }).input.rubricVersion).toBe(LEGACY_RUBRIC_VERSION);
    expect(validateInsightBackup({ ...backup, result: { ...validResult, rubric: scoredRubric() } }).result?.rubric?.version).toBe(REVIEW_RUBRIC_VERSION);
    expect(() => validateInsightBackup({ ...backup, result: null })).toThrow('Missing');
    expect(() => validateInsightBackup({ ...backup, images: [{ id: 'sketch-1', base64: 'aW52YWxpZA==', hash: 'b'.repeat(64), width: 1, height: 1 }] })).toThrow();
  });
  it('uses the official SDK with no retries and sends no recording or key in the prompt', async () => {
    const { reviewWithGemini, safeProviderError } = await import('../lib/ai-insights/gemini');
    mocks.generate.mockResolvedValue({ text: JSON.stringify({ ...validResult, rubric: scoredRubric() }), usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 100, totalTokenCount: 150 } });
    const reviewed = await reviewWithGemini(input, [], 'test-model', new AbortController().signal);
    expect(reviewed.result.summary).toBe(validResult.summary); expect(reviewed.usage.totalTokens).toBe(150);
    expect(mocks.options.mock.lastCall?.[0].httpOptions.retryOptions.attempts).toBe(1);
    const request = mocks.generate.mock.lastCall?.[0];
    expect(request.config.httpOptions.retryOptions.attempts).toBe(1); expect(request.config.maxOutputTokens).toBe(12288);
    expect(JSON.stringify(request.contents)).not.toContain('apiKey'); expect(request.config.tools).toBeUndefined();
    expect(safeProviderError({ status: 429, message: 'secret' })).toContain('quota');
    expect(safeProviderError({ status: 400, message: 'API key expired' })).toContain('expired');
    expect(safeProviderError({ status: 400, message: JSON.stringify({ error: { message: 'response_json_schema produces too many states for serving' } }) })).toContain('schema needs adjusting');
    expect(safeProviderError(new Error('secret'))).not.toContain('secret');
    mocks.generate.mockResolvedValue({ text: '' });
    await expect(reviewWithGemini(input, [], 'test-model', new AbortController().signal)).rejects.toThrow('empty review');
  });
});
