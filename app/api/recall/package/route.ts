import { z } from 'zod';
import { sameFocusOrigin } from '@/lib/focus/http';
import { recallDeckName } from '@/lib/recall-decks';
import { commitAnkiPackage, exportAnkiPackage, previewAnkiPackage, MAX_ANKI_PACKAGE } from '@/lib/anki-package';
export const runtime = 'nodejs';
export async function GET(request: Request) {
  try { const url = new URL(request.url), deck = url.searchParams.get('deck'); const name = deck ? recallDeckName.parse(deck) : undefined; const bytes = await exportAnkiPackage(name, url.origin); return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="recall-decks.apkg"', 'Cache-Control': 'no-store' } }); }
  catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Could not export Anki package.' }, { status: 400 }); }
}
export async function POST(request: Request) {
  if (!sameFocusOrigin(request)) return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  try {
    if (request.headers.get('content-type')?.includes('application/json')) {
      const value = z.object({ token: z.uuid(), fingerprint: z.string().length(64), duplicates: z.enum(['skip', 'update']) }).parse(await request.json());
      const result = await commitAnkiPackage(value.token, value.fingerprint, value.duplicates); return Response.json(result, { status: result.ok ? 200 : 409 });
    }
    if (Number(request.headers.get('content-length') || 0) > MAX_ANKI_PACKAGE + 1_000_000) throw new Error('Choose a package up to 50 MB.');
    const form = await request.formData(), file = form.get('file'), duplicates = z.enum(['skip', 'update']).parse(form.get('duplicates') || 'skip');
    if (!(file instanceof File)) throw new Error('Choose an Anki .apkg file.');
    return Response.json(await previewAnkiPackage(file, duplicates));
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Could not read the package.' }, { status: 400 }); }
}
