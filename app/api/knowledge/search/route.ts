import { NextResponse } from 'next/server';
import { searchKnowledge } from '@/lib/knowledge-index';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams.get('q') ?? '';
    return NextResponse.json(await searchKnowledge(query), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Knowledge search failed', error);
    return NextResponse.json({ error: 'Could not search documents.' }, { status: 500 });
  }
}
