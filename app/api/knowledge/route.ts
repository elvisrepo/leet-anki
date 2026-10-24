import { NextResponse } from 'next/server';
import { getKnowledgeSnapshot } from '@/lib/knowledge-queries';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    return NextResponse.json(await getKnowledgeSnapshot(new URL(request.url).searchParams.get('after')), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Knowledge query failed', error);
    return NextResponse.json({ error: 'Could not load documents. Try again.' }, { status: 500 });
  }
}
