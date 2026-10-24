import { GoogleGenAI, type GenerateContentParameters } from '@google/genai';
import { insightsConfig } from './config';
import { validateInsightResult, type InsightSnapshot } from './contracts';
import { geminiReviewJsonSchema } from './gemini-schema';
import { REVIEW_INSTRUCTIONS, reviewPrompt } from './prompt';

export type ReviewImage = { id: string; bytes: Buffer };
export type ReviewProvider = (input: InsightSnapshot, images: ReviewImage[], model: string, signal: AbortSignal) => Promise<{ result: ReturnType<typeof validateInsightResult>; usage: Record<string, number> }>;

export function safeProviderError(error: unknown): string {
  const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
  const message = error && typeof error === 'object' && 'message' in error ? String(error.message) : '';
  if (/api.?key.{0,30}(expired|invalid|not valid)/i.test(message)) return 'Gemini reports an invalid or expired API key. Replace GEMINI_API_KEY on the server; no automatic retry was made.';
  if (status === 401 || status === 403) return `Gemini rejected authentication (HTTP ${status}). Check the server API key and its permissions; no automatic retry was made.`;
  if (status === 400 && /schema|constraint|too many states|too much branching/i.test(message)) return 'Gemini rejected the structured-output schema (HTTP 400). The server review schema needs adjusting; this does not indicate that your API key or sketch is invalid. No automatic retry was made.';
  if (status === 400) return 'Gemini rejected the key or request configuration (HTTP 400). Check that GEMINI_API_KEY is a Gemini Developer API key and the model supports image input and structured output. No automatic retry was made.';
  if (status === 429) return 'Gemini quota/rate limit reached. No automatic retry was made. Try again later.';
  if (status === 404) return 'The configured Gemini model is unavailable for this key. Check GEMINI_INSIGHTS_MODEL.';
  if (status >= 500) return 'Gemini is temporarily unavailable. No automatic retry was made.';
  return 'The review did not complete or returned invalid feedback. No automatic retry was made; an interrupted request may have used quota.';
}
export function geminiReviewRequest(input: InsightSnapshot, images: ReviewImage[], model: string, signal: AbortSignal): GenerateContentParameters {
  return {
    model,
    contents: [{ role: 'user', parts: [
      { text: reviewPrompt(input, images.map((img) => img.id)) },
      ...images.flatMap((img) => [{ text: `Saved sketch image: ${img.id}` }, { inlineData: { mimeType: 'image/png', data: img.bytes.toString('base64') } }]),
    ] }],
    config: { systemInstruction: REVIEW_INSTRUCTIONS, responseMimeType: 'application/json', responseJsonSchema: geminiReviewJsonSchema, maxOutputTokens: 4096, abortSignal: signal, httpOptions: { retryOptions: { attempts: 1 }, timeout: insightsConfig().timeoutMs } },
  };
}

export const reviewWithGemini: ReviewProvider = async (input, images, model, signal) => {
  const config = insightsConfig();
  const client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY?.trim(), vertexai: false, httpOptions: { timeout: config.timeoutMs, retryOptions: { attempts: 1 } } });
  const response = await client.models.generateContent(geminiReviewRequest(input, images, model, signal));
  if (!response.text) throw new Error('Empty review');
  const result = validateInsightResult(JSON.parse(response.text), input, images.map((image) => image.id));
  const usage: Record<string, number> = {};
  const metadata = response.usageMetadata;
  if (metadata?.promptTokenCount !== undefined) usage.inputTokens = metadata.promptTokenCount;
  if (metadata?.candidatesTokenCount !== undefined) usage.outputTokens = metadata.candidatesTokenCount;
  if (metadata?.totalTokenCount !== undefined) usage.totalTokens = metadata.totalTokenCount;
  return { result, usage };
};
