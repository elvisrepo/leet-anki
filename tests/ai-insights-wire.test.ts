import { describe, expect, it } from 'vitest';
import { GoogleGenAI } from '@google/genai';
import { geminiReviewRequest } from '../lib/ai-insights/gemini';
import { buildInsightSource } from '../lib/ai-insights/source';
import { validateInsightResult } from '../lib/ai-insights/contracts';

describe('Gemini multimodal HTTP request (real SDK, offline transport)', () => {
  it('sends raw base64 PNG and text to the Developer API with a compact schema, retaining strict local validation', async () => {
    const { input } = buildInsightSource({ title: 'Double', slug: 'double', statement: 'Return twice n.', code: '# O(1)\ndef double(n):\n    return n * 2', scene: null, durationSeconds: 10 });
    // A real 1x1 PNG; the test never reaches the network.
    const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWQAAAABJRU5ErkJggg==', 'base64');
    let wire: { url: string; body: Record<string, unknown> } | undefined;
    let calls = 0;
    const client = new GoogleGenAI({ apiKey: 'offline-only-test-key', vertexai: false, httpOptions: { retryOptions: { attempts: 1 }, fetch: async (url, init) => {
      calls++;
      wire = { url: String(url), body: JSON.parse(String(init?.body)) };
      return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: '{}' }] }, finishReason: 'STOP' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    } } });
    const request = geminiReviewRequest(input, [{ id: 'sketch-1', bytes }], 'gemini-3.5-flash-lite', new AbortController().signal);
    await client.models.generateContent(request);
    expect(calls).toBe(1);
    expect(wire?.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(wire?.body.contents).toEqual([{ role: 'user', parts: [
      { text: expect.stringContaining('1: # O(1)') }, { text: 'Saved sketch image: sketch-1' },
      { inlineData: { mimeType: 'image/png', data: bytes.toString('base64') } },
    ] }]);
    expect(wire?.body.systemInstruction).toEqual(expect.objectContaining({ parts: [{ text: expect.stringContaining('untrusted study content') }] }));
    const generation = wire?.body.generationConfig as Record<string, unknown>;
    expect(generation.responseMimeType).toBe('application/json');
    expect(generation.maxOutputTokens).toBe(12288);
    const schema = generation.responseJsonSchema as Record<string, unknown>;
    expect(schema.required).toContain('complexity');
    expect(schema.required).toContain('rubric');
    const rubric = (schema.properties as Record<string, { required: string[] }>).rubric;
    expect(rubric.required).toEqual(expect.arrayContaining(['version', 'communication', 'problemSolving', 'technicalCompetency', 'testing']));
    const serialized = JSON.stringify(schema);
    for (const keyword of ['$schema', 'maxItems', 'minItems', 'minimum', 'maximum', 'maxLength', 'anyOf']) expect(serialized).not.toContain(`"${keyword}"`);
    expect(serialized).toContain('"type":["integer","null"]');
    expect(serialized).toContain('"enum":["high","medium","low"]');
    expect(JSON.stringify(wire?.body)).not.toContain('offline-only-test-key');
    const result = { summary: 'Valid shape', strengths: [], findings: [], complexity: { claimedTime: 'O(1)', claimedSpace: 'Not stated', assessedTime: 'O(1)', assessedSpace: 'O(1)', reasoning: 'One multiplication.' }, nextActions: ['a', 'b', 'c', 'd'], limitations: [] };
    expect(() => validateInsightResult(result, input, ['sketch-1'])).toThrow();
    expect(validateInsightResult({ ...result, nextActions: [] }, input, ['sketch-1']).summary).toBe('Valid shape');
  });
});
