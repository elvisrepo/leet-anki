'use server';
import { revalidatePath } from 'next/cache';
import { updateAttemptDuration } from '@/lib/attempt-duration-storage';
import type { AttemptDurationResult } from '@/lib/attempt-duration';
export async function saveAttemptDuration(input: unknown): Promise<AttemptDurationResult> {
  try {
    const result = await updateAttemptDuration(input);
    if (result.ok) revalidatePath('/', 'layout');
    return result;
  } catch { return { ok: false, error: 'Could not save the attempt time. Please try again.' }; }
}
