import { z } from 'zod';
import { newInsightResultSchema, thoroughReviewRubricSchema } from './contracts';
import { REVIEW_DIMENSIONS } from './rubric';

type JsonSchema = Record<string, unknown>;

/**
 * Gemini's constrained decoder can reject nested bounded arrays and Zod's
 * safe-integer bounds with HTTP 400 (too many grammar states). Send the shape
 * and enums, and enforce all size/range/evidence limits locally with Zod.
 * https://ai.google.dev/gemini-api/docs/structured-output#limitations
 */
function generationShape(node: JsonSchema): JsonSchema {
  const result: JsonSchema = {};
  if (node.type !== undefined) result.type = node.type;
  if (node.enum !== undefined) result.enum = node.enum;
  if (node.const !== undefined) result.enum = [node.const];
  if (node.required !== undefined) result.required = node.required;
  if (node.additionalProperties !== undefined) result.additionalProperties = node.additionalProperties;
  if (node.properties) result.properties = Object.fromEntries(Object.entries(node.properties as Record<string, JsonSchema>).map(([name, schema]) => [name, generationShape(schema)]));
  if (node.items) result.items = generationShape(node.items as JsonSchema);
  if (Array.isArray(node.anyOf)) {
    const choices = node.anyOf.map((choice) => generationShape(choice));
    // The nullable primitive fields need no alternative grammar branches.
    if (choices.every((choice) => Object.keys(choice).length === 1 && typeof choice.type === 'string')) result.type = choices.map((choice) => choice.type);
    else result.anyOf = choices;
  }
  return result;
}

// Four substantive dimension explanations, not a mandatory 21-row checklist.
const providerResultSchema = newInsightResultSchema.omit({ omittedFindings: true }).extend({ rubric: thoroughReviewRubricSchema });
export const geminiReviewJsonSchema = generationShape(z.toJSONSchema(providerResultSchema));

function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }

/** Convert the provider's keyed criteria to the existing persisted/UI arrays. */
export function normalizeReviewResponse(value: unknown): unknown {
  if (!record(value) || !record(value.rubric)) return value;
  const rubric = { ...value.rubric };
  for (const { key } of REVIEW_DIMENSIONS) {
    const dimension = rubric[key];
    if (!record(dimension)) continue;
    const criteria = record(dimension.criteria) ? Object.entries(dimension.criteria).map(([id, criterion]) => record(criterion) ? { ...criterion, id } : criterion) : dimension.criteria;
    let evidence = dimension.evidence;
    // A redundant dimension-level reference list can be reconstructed from its
    // own criterion references, without inventing scores or evidence.
    if (Array.isArray(evidence) && !evidence.length && Array.isArray(criteria)) {
      evidence = [...new Map(criteria.flatMap((criterion) => record(criterion) && Array.isArray(criterion.evidence) ? criterion.evidence : []).map((ref) => [JSON.stringify(ref), ref])).values()].slice(0, 6);
    }
    rubric[key] = { ...dimension, criteria, evidence };
  }
  return { ...value, rubric };
}
