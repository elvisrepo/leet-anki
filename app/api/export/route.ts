import { NextResponse } from 'next/server';
import { createBackupArchive, inspectBackupArchive } from '@/lib/backup-archive-storage';
import { prepareWorkspaceBackup } from '@/lib/workspace-backup-storage';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const { payload, options } = await prepareWorkspaceBackup();
    if (new URL(request.url).searchParams.get('inspect') === '1') return NextResponse.json(await inspectBackupArchive(payload, options), { headers: { 'Cache-Control': 'no-store' } });
    return new Response(await createBackupArchive(payload, options), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="leet-anki-workspace-${payload.exportedAt.slice(0, 10)}.zip"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('Backup export failed', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Could not create backup.' }, { status: 500 });
  }
}
