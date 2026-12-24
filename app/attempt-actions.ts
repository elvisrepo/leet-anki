'use server';
import { revalidatePath } from 'next/cache';
import { updateAttemptDuration } from '@/lib/attempt-duration-storage';
import type { AttemptDurationResult } from '@/lib/attempt-duration';
import { deleteStoredAttempt, type DeleteAttemptResult } from '@/lib/attempt-deletion';
import { requireAppAccess } from '@/lib/require-app-access';
export async function deleteAttempt(input: unknown): Promise<DeleteAttemptResult> {
  await requireAppAccess();
  try {
    const result = await deleteStoredAttempt(input);
    if (result.ok) revalidatePath('/', 'layout');
    return result;
  } catch { return { ok: false, error: 'Could not delete the attempt. Please try again.' }; }
}
export async function saveAttemptDuration(input: unknown): Promise<AttemptDurationResult> {
  await requireAppAccess();
  try {
    const result = await updateAttemptDuration(input);
    if (result.ok) revalidatePath('/', 'layout');
    return result;
  } catch { return { ok: false, error: 'Could not save the attempt time. Please try again.' }; }
}
