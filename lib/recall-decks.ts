import { z } from 'zod';
export const recallDeckName = z.string().trim().min(1).max(120).regex(/^[^\r\n\t\x00-\x1f]+$/).transform((s) => s.replace(/ +/g, ' '));
export const recallTags = z.array(z.string().trim().min(1).max(50).regex(/^[^\s\x00-\x1f]+$/)).max(30).transform((tags) => [...new Set(tags.map((t) => t.toLowerCase()))]);
export function tagsFromText(value: string): string[] { return value.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean); }
export const recallMetadata = z.object({ deck: recallDeckName.default('General'), tags: recallTags.default([]) });
export const recallSourceUrl = z.string().max(2048).refine((s) => { try { const u = new URL(s); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password; } catch { return false; } });
