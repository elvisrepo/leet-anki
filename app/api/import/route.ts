import { NextResponse, type NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { parseAndValidate } from '@/lib/backup';
import { applyImportPayload } from '@/lib/queries';
import { stageBackupArchive } from '@/lib/backup-archive-storage';
import { MAX_JSON_BACKUP_BYTES, MAX_ARCHIVE_BYTES } from '@/lib/backup-limits';
import { hasAppAccess } from '@/lib/app-access';
import { sameFocusOrigin } from '@/lib/focus/http';
import { hasTrustedHost, UNTRUSTED_HOST } from '@/lib/trusted-host';
import { stageBrowserBookmarks, stageDesktopPreferences } from '@/lib/workspace-backup-storage';

export const runtime = 'nodejs';
export async function POST(request: NextRequest) {
  // The proxy skips this route, so it repeats the proxy's host check.
  if (!hasTrustedHost(request)) return NextResponse.json({ ok: false, errors: [UNTRUSTED_HOST] }, { status: 403 });
  // A text/plain POST needs no CORS preflight, so any website could otherwise replace the workspace.
  if (!sameFocusOrigin(request)) return NextResponse.json({ ok: false, errors: ['Invalid request origin.'] }, { status: 403 });
  if (!hasAppAccess(request)) return NextResponse.json({ ok: false, errors: ['Sign in before restoring a backup.'] }, { status: 401 });
  const archive = ['application/zip', 'application/octet-stream'].includes(request.headers.get('content-type')?.split(';')[0].trim() ?? '');
  const limit = archive ? MAX_ARCHIVE_BYTES : MAX_JSON_BACKUP_BYTES;
  const tooLarge = () => NextResponse.json({ ok: false, errors: [archive ? 'Backup exceeds the 10 GB archive limit.' : 'JSON backup exceeds the 500 MB limit.'] }, { status: 413 });
  if (Number(request.headers.get('content-length')) > limit) return tooLarge();
  if (!request.body) return NextResponse.json({ ok: false, errors: ['Choose a ZIP or JSON backup.'] }, { status: 400 });
  let staged: Awaited<ReturnType<typeof stageBackupArchive>> | undefined;
  try {
    let payload;
    if (archive) {
      try { staged = await stageBackupArchive(request.body); }
      catch (error) {
        return NextResponse.json({ ok: false, errors: [error instanceof Error ? error.message : 'Invalid backup archive.'] }, { status: 400 });
      }
      payload = staged.payload;
    } else {
      const reader = request.body.getReader();
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > limit) { await reader.cancel(); return tooLarge(); }
        chunks.push(next.value);
      }
      const parsed = parseAndValidate(Buffer.concat(chunks).toString('utf8'));
      if (!parsed.ok) return NextResponse.json({ ok: false, errors: parsed.errors }, { status: 400 });
      payload = parsed.payload;
    }
    const result = await applyImportPayload(payload, staged?.sources, staged?.workspace ? { recordings: staged.recordings, workingCode: staged.workspace.workingCode } : undefined);
    const warnings: string[] = [...(result.warnings ?? [])];
    let desktopRestored = false;
    if (staged?.workspace?.desktop && request.headers.get('x-restore-desktop') === '1') {
      try { await stageDesktopPreferences(staged.workspace.desktop); desktopRestored = true; }
      catch { warnings.push('Application data was restored, but desktop preferences could not be staged. Check the desktop profile permissions.'); }
    }
    let bookmarksRestored = false;
    if (staged?.workspace?.browser && request.headers.get('x-restore-desktop') === '1') {
      try { await stageBrowserBookmarks(staged.workspace.browser); bookmarksRestored = true; }
      catch { warnings.push('Browser bookmarks could not be staged. Check the desktop profile permissions.'); }
    }
    revalidatePath('/', 'layout');
    return NextResponse.json({ ok: true, ...result, recordings: result.recordings ?? 0, desktopRestored, bookmarksRestored, warnings });
  } catch (error) {
    console.error('Backup restore failed', error);
    return NextResponse.json({ ok: false, errors: ['Import failed. Existing data, recordings and PDFs were retained if validation or the database transaction failed.'] }, { status: 500 });
  } finally { await staged?.close(); }
}
