import { NextResponse } from 'next/server';
import { getExportPayload } from '@/lib/queries';

export const dynamic = 'force-dynamic';

export async function GET() {
  const payload = await getExportPayload();
  return NextResponse.json(payload, {
    headers: {
      'Content-Disposition': `attachment; filename="leet-anki-export-${payload.exportedAt.slice(0, 10)}.json"`,
    },
  });
}
