import { NextResponse } from 'next/server';
import { getKnowledgeDocuments } from '@/lib/knowledge-queries';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    return NextResponse.json(await getKnowledgeDocuments(), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Knowledge query failed', error);
    return NextResponse.json({ error: 'Could not load documents. Try again.' }, { status: 500 });
  }
}
