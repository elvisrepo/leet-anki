import { describe, expect, it, vi } from 'vitest';
import { buildInsightSource } from '../lib/ai-insights/source';
import { insightResultSchema, validateInsightResult, validateInsightBackup } from '../lib/ai-insights/contracts';
import { reviewPrompt, REVIEW_INSTRUCTIONS } from '../lib/ai-insights/prompt';

const mocks = vi.hoisted(() => ({ generate: vi.fn(), options: vi.fn() }));
vi.mock('@google/genai', () => ({ GoogleGenAI: class { models = { generateContent: mocks.generate }; constructor(options: unknown) { mocks.options(options); } } }));
const saved = { title: 'Contains Duplicate', slug: 'contains-duplicate', statement: '<p>Return <b>true</b> for duplicates.</p><p>Constraints: finite list.</p>', code: '# O(n) time, O(n) space\ndef solve(nums):\n    return len(nums) != len(set(nums))', scene: { elements: [{ id: 'explanation', type: 'text', text: 'Use a set. O(n) time and space.' }], files: {} }, durationSeconds: 120 };
const input = buildInsightSource(saved).input;
export const validResult = {
  summary: 'The set comparison matches the intended duplicate check.', strengths: ['Simple implementation.'],
  findings: [{ category: 'complexity' as const, priority: 'low' as const, observation: 'Average-case time claim.', reasoning: 'Set insertion is average constant time.', suggestedAction: 'State the hashing assumption.', evidence: [{ startLine: 1, endLine: 3, elementIds: ['explanation'], cropId: null }] }],
  complexity: { claimedTime: 'O(n)', claimedSpace: 'O(n)', assessedTime: 'O(n) expected', assessedSpace: 'O(n)', reasoning: 'A set holds up to n unique values.' }, nextActions: ['Explain hashing assumptions.'], limitations: ['No tests were executed.'],
};
describe('AI solution insight contracts', () => {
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
    expect(() => validateInsightBackup({ ...backup, result: null })).toThrow('Missing');
    expect(() => validateInsightBackup({ ...backup, images: [{ id: 'sketch-1', base64: 'aW52YWxpZA==', hash: 'b'.repeat(64), width: 1, height: 1 }] })).toThrow();
  });
  it('uses the official SDK with no retries and sends no recording or key in the prompt', async () => {
    const { reviewWithGemini, safeProviderError } = await import('../lib/ai-insights/gemini');
    mocks.generate.mockResolvedValue({ text: JSON.stringify(validResult), usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 100, totalTokenCount: 150 } });
    const reviewed = await reviewWithGemini(input, [], 'test-model', new AbortController().signal);
    expect(reviewed.result.summary).toBe(validResult.summary); expect(reviewed.usage.totalTokens).toBe(150);
    expect(mocks.options.mock.lastCall?.[0].httpOptions.retryOptions.attempts).toBe(1);
    const request = mocks.generate.mock.lastCall?.[0];
    expect(request.config.httpOptions.retryOptions.attempts).toBe(1); expect(request.config.maxOutputTokens).toBe(4096);
    expect(JSON.stringify(request.contents)).not.toContain('apiKey'); expect(request.config.tools).toBeUndefined();
    expect(safeProviderError({ status: 429, message: 'secret' })).toContain('quota');
    expect(safeProviderError({ status: 400, message: 'API key expired' })).toContain('expired');
    expect(safeProviderError({ status: 400, message: JSON.stringify({ error: { message: 'response_json_schema produces too many states for serving' } }) })).toContain('schema needs adjusting');
    expect(safeProviderError(new Error('secret'))).not.toContain('secret');
    mocks.generate.mockResolvedValue({ text: '' });
    await expect(reviewWithGemini(input, [], 'test-model', new AbortController().signal)).rejects.toThrow('Empty');
  });
});
