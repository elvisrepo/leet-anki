'use server';
import { revalidatePath } from 'next/cache';
import { browserSelectionSourceSchema } from '@/lib/browser-selection';
import { selectionMarkdown } from '@/lib/selection-markdown';
import { browserSelectionProblems, storeBrowserSelection } from '@/lib/browser-selection-storage';
import { requireAppAccess } from '@/lib/require-app-access';
export async function loadBrowserSelectionProblems() {
  await requireAppAccess();
  try { return { ok: true as const, problems: await browserSelectionProblems() }; }
  catch { return { ok: false as const, error: 'Could not load problems. Try again.' }; }
}
export async function prepareBrowserSelection(input: unknown) {
  await requireAppAccess();
  try {
    const source=browserSelectionSourceSchema.parse(input);
    return { ok:true as const, problems:await browserSelectionProblems(), ...selectionMarkdown(source,source.url) };
  } catch(error) { return {ok:false as const,error:error instanceof Error ? error.message : 'Could not prepare this selection.'}; }
}
export async function saveBrowserSelection(input: unknown) {
  await requireAppAccess();
  try {
    const result = await storeBrowserSelection(input);
    if (result.problemHref) revalidatePath(result.problemHref);
    revalidatePath('/cards');
    revalidatePath('/notes', 'layout');
    return { ok: true as const, ...result };
  } catch (error) { return { ok: false as const, error: error instanceof Error ? error.message : 'Could not save the selection. Try again.' }; }
}
