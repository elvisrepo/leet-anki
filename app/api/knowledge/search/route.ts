import { NextResponse } from 'next/server';
import { searchKnowledge, searchKnowledgeResults } from '@/lib/knowledge-index';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query = params.get('q') ?? '';
    if (query.length > 2000) return NextResponse.json({ error: 'Search is limited to 2000 characters.' }, { status: 400 });
    return NextResponse.json(await (params.get('details') === '1' ? searchKnowledgeResults(query) : searchKnowledge(query)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Knowledge search failed', error);
    return NextResponse.json({ error: 'Could not search documents.' }, { status: 500 });
  }
}
