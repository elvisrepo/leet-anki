import { z } from 'zod';

export const INSIGHTS_VERSION = '1';
export const MAX_ARTIFACT_BYTES = 6_000_000;
export const MAX_REQUEST_BYTES = 8_100_000;
const text = z.string().max(4000);
export const evidenceSchema = z.object({
  startLine: z.number().int().min(1).nullable(),
  endLine: z.number().int().min(1).nullable(),
  elementIds: z.array(z.string().max(200)).max(20),
  cropId: z.string().max(100).nullable(),
});
export const insightResultSchema = z.object({
  summary: text,
  strengths: z.array(text).max(6),
  findings: z.array(z.object({
    category: z.enum(['correctness', 'edge_cases', 'complexity', 'clarity', 'consistency']),
    priority: z.enum(['high', 'medium', 'low']),
    observation: text,
    reasoning: text,
    suggestedAction: text,
    evidence: z.array(evidenceSchema).min(1).max(8),
  })).max(10),
  complexity: z.object({ claimedTime: text, claimedSpace: text, assessedTime: text, assessedSpace: text, reasoning: text }),
  nextActions: z.array(text).max(3),
  limitations: z.array(text).max(10),
});
export type InsightResult = z.infer<typeof insightResultSchema>;
export type InsightEvidence = z.infer<typeof evidenceSchema>;
export const snapshotSchema = z.object({
  version: z.literal(INSIGHTS_VERSION),
  title: z.string().max(500),
  problemSlug: z.string().max(500),
  statement: z.string().max(100_000),
  code: z.string().min(1).max(100_000),
  language: z.literal('python'),
  durationSeconds: z.number().int().nonnegative().nullable(),
  elementIds: z.array(z.string().max(200)).max(20_000),
  labels: z.array(z.object({ id: z.string().max(200), text: z.string().max(50_000) })).max(20_000),
  warnings: z.array(z.string().max(1000)).max(30),
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  imageHashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(3),
  testEvidence: z.literal('No saved execution evidence. Tests were not run by this review.'),
});
export type InsightSnapshot = z.infer<typeof snapshotSchema>;
export const submitSchema = z.object({
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  images: z.array(z.object({ id: z.string().regex(/^sketch-[1-3]$/), base64: z.string().max(8_000_000) })).max(3),
  codeOnly: z.boolean(),
  generation: z.string().uuid().optional(),
}).strict();
export type InsightSubmit = z.infer<typeof submitSchema>;
export const insightStatusSchema = z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']);
export type InsightStatus = z.infer<typeof insightStatusSchema>;
export type InsightSummary = {
  id: string; status: InsightStatus; model: string; createdAt: string;
  finishedAt: string | null; error: string | null; usage: Record<string, number> | null;
};
export type InsightDetail = InsightSummary & { input: InsightSnapshot; result: InsightResult | null; imageIds: string[] };

/** Validate references as well as JSON shape; model output is not trusted. */
export function validateInsightResult(value: unknown, input: InsightSnapshot, imageIds: string[]): InsightResult {
  const result = insightResultSchema.parse(value);
  const lines = input.code.split(/\r\n?|\n/).length;
  for (const finding of result.findings) for (const ref of finding.evidence) {
    if ((ref.startLine === null) !== (ref.endLine === null) || (ref.startLine !== null && (ref.endLine! < ref.startLine || ref.endLine! > lines))) throw new Error('Invalid code evidence');
    if (ref.elementIds.some((id) => !input.elementIds.includes(id))) throw new Error('Invalid sketch evidence');
    if (ref.cropId !== null && !imageIds.includes(ref.cropId)) throw new Error('Invalid image evidence');
    if (ref.startLine === null && !ref.elementIds.length && ref.cropId === null) throw new Error('Missing evidence');
  }
  return result;
}

export const insightBackupSchema = z.object({
  id: z.string().uuid(), status: insightStatusSchema, model: z.string().min(1).max(200),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/), generation: z.string().max(100),
  input: snapshotSchema, result: insightResultSchema.nullable(), error: z.string().max(1000).nullable(),
  usage: z.record(z.string().max(100), z.number().nonnegative()).nullable(),
  createdAt: z.iso.datetime(), finishedAt: z.iso.datetime().nullable(),
  images: z.array(z.object({ id: z.string().regex(/^sketch-[1-3]$/), base64: z.string().max(8_000_000), hash: z.string().regex(/^[a-f0-9]{64}$/), width: z.number().int().min(1).max(4096), height: z.number().int().min(1).max(4096) })).max(3),
});
export type InsightBackup = z.infer<typeof insightBackupSchema>;

export function validateInsightBackup(value: unknown): InsightBackup {
  const row = insightBackupSchema.parse(value);
  if (new Set(row.images.map((img) => img.id)).size !== row.images.length) throw new Error('Duplicate review images');
  let bytes = 0;
  for (const image of row.images) {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image.base64) || image.base64.length % 4) throw new Error('Invalid review image');
    const decoded = atob(image.base64); bytes += decoded.length;
    if (!decoded.startsWith('\x89PNG\r\n\x1a\n') || decoded.length < 24) throw new Error('Invalid PNG');
    const width = [...decoded.slice(16, 20)].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
    const height = [...decoded.slice(20, 24)].reduce((n, c) => n * 256 + c.charCodeAt(0), 0);
    if (width !== image.width || height !== image.height) throw new Error('Invalid PNG dimensions');
  }
  if (bytes > MAX_ARTIFACT_BYTES || row.input.imageHashes.length !== row.images.length || row.images.some((img, i) => img.hash !== row.input.imageHashes[i])) throw new Error('Invalid review image bundle');
  if (row.status === 'succeeded' && !row.result) throw new Error('Missing saved review');
  if (row.result) validateInsightResult(row.result, row.input, row.images.map((img) => img.id));
  return row;
}
