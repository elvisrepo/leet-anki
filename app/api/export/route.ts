import { NextResponse } from 'next/server';
import { getExportPayload } from '@/lib/queries';
import { createBackupArchive } from '@/lib/backup-archive-storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const payload = await getExportPayload({ includeStudyPdfs: false });
    return new Response(await createBackupArchive(payload), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="leet-anki-export-${payload.exportedAt.slice(0, 10)}.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Backup export failed', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not create backup.' }, { status: 500 });
  }
}
