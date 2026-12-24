'use server';
import type { RecallTextOptions } from '@/lib/recall-text';
import { previewRecallImport as preview, importRecallText as commit } from '@/lib/recall-import-storage';
import { requireAppAccess } from '@/lib/require-app-access';
export type { RecallImportRow } from '@/lib/recall-import-storage';
export async function previewRecallImport(text: string, options: RecallTextOptions) { await requireAppAccess(); return preview(text, options); }
export async function importRecallText(text: string, options: RecallTextOptions, fingerprint: string) { await requireAppAccess(); return commit(text, options, fingerprint); }
