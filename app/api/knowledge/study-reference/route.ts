import { NextResponse } from 'next/server';
import { getStudyResource, getStudyUnit } from '@/lib/study-queries';
import { getProblemCards } from '@/lib/queries';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^study:[\w-]{1,80}$/.test(id)) return NextResponse.json({ error: 'Choose study notes to preview.' }, { status: 400, headers });
  try {
    const unit = await getStudyUnit(id.slice(6));
    const resource = unit ? await getStudyResource(unit.resourceId) : null;
    const topic = resource?.topicId ? await getStudyResource(resource.topicId) : null;
    if (!unit || !resource || resource.topicId && !topic) return NextResponse.json({ error: 'These notes are no longer available. They may have been moved to Trash.' }, { status: 404, headers });
    const href = `/study/${resource.id}?unit=${encodeURIComponent(unit.id)}${resource.topicId ? '&notes=material' : ''}`;
    const cards = await getProblemCards(unit.blocks.flatMap(block => block.type === 'problem' ? [block.problemId] : []));
    return NextResponse.json({ title: `${resource.title} · ${unit.title}`, href, topicHref: topic ? `/study/${topic.id}` : href, blocks: unit.blocks, cards }, { headers });
  } catch (error) {
    console.error('Study reference failed', error);
    return NextResponse.json({ error: 'Could not load these notes. Check your connection and try again.' }, { status: 500, headers });
  }
}
