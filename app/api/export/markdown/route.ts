import { createMarkdownExport, MarkdownExportError } from '@/lib/markdown-export-storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const kind = url.searchParams.get('kind');
  const id = url.searchParams.get('id');
  if ((kind !== null && kind !== 'note' && kind !== 'journal') || (id !== null && (!kind || !id || id.length > 100 || (kind === 'journal' && (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0))))) {
    return Response.json({ error: 'Choose notes, journals, or a valid individual document.' }, { status: 400 });
  }
  try {
    const stream = await createMarkdownExport({ kind: kind ?? undefined, id: id ?? undefined }, url.origin);
    return new Response(stream, { headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="leet-anki-${kind ?? 'notes-and-journals'}-markdown-${new Date().toISOString().slice(0, 10)}.zip"`,
      'Cache-Control': 'no-store',
    } });
  } catch (error) {
    console.error('Markdown export failed', error);
    return Response.json({ error: error instanceof MarkdownExportError ? error.message : 'Could not create the Markdown export. Please try again.' }, { status: error instanceof MarkdownExportError ? error.status : 500 });
  }
}
