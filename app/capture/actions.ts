'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { saveQuickCapture } from '@/lib/quick-capture';
import { MAX_IMAGE_BYTES } from '@/lib/journal';

export async function capture(form: FormData) {
  if (process.env.APP_PASSCODE && (await cookies()).get('leet_anki_pass')?.value !== process.env.APP_PASSCODE) return { ok: false as const, error: 'Sign in to your workspace before saving.' };
  const image = form.get('image');
  if (image instanceof File && image.size > MAX_IMAGE_BYTES) return { ok: false as const, error: 'Choose an image under 5 MB.' };
  try {
    const href = await saveQuickCapture({ id: String(form.get('id') ?? ''), title: String(form.get('title') ?? ''), text: String(form.get('text') ?? ''), topicId: String(form.get('topicId') ?? ''),
      ...(image instanceof File && image.size ? { image: { mime: image.type, bytes: Buffer.from(await image.arrayBuffer()) } } : {}) });
    revalidatePath('/'); revalidatePath('/notes', 'layout'); revalidatePath('/study', 'layout');
    return { ok: true as const, href };
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const safe = /^(Invalid capture|Add some text|Choose a |This image|This topic|Restore the topic|This capture|Too many blocks|Entry is too large)/.test(message);
    return { ok: false as const, error: safe ? message : 'Could not save. Your draft is kept; try again.' };
  }
}
