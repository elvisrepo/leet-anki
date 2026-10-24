import { z } from 'zod';
import { insightResultSchema } from './contracts';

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

export const geminiReviewJsonSchema = generationShape(z.toJSONSchema(insightResultSchema));
