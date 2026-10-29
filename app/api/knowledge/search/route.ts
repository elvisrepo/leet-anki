import { NextResponse } from 'next/server';
import { searchKnowledge } from '@/lib/knowledge-index';
import { searchEverything } from '@/lib/global-search-storage';
import { isSearchKind } from '@/lib/global-search';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query = params.get('q') ?? '';
    const kind = params.get('kind') || undefined;
    if (kind && !isSearchKind(kind)) return NextResponse.json({ error: 'Unknown search type.' }, { status: 400 });
    if (query.length > 2000) return NextResponse.json({ error: 'Search is limited to 2000 characters.' }, { status: 400 });
    return NextResponse.json(await (params.get('details') === '1' ? searchEverything(query, kind && isSearchKind(kind) ? kind : undefined) : searchKnowledge(query)), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Knowledge search failed', error);
    return NextResponse.json({ error: 'Could not search documents.' }, { status: 500 });
  }
}
