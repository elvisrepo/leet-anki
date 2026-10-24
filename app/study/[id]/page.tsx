import { notFound } from 'next/navigation';
import { StudyWorkspace } from '@/components/study/study-workspace';
import { getStudyResource, getStudyUnit, listStudyAnnotations, listStudyResources, listStudyUnits } from '@/lib/study-queries';
import { getKnowledgeSnapshot } from '@/lib/knowledge-queries';
import { getProblemCards } from '@/lib/queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Study material' };
export default async function StudyResourcePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ unit?: string; page?: string; t?: string; highlight?: string; video?: string }> }) {
  const { id } = await params, search = await searchParams;
  const [resources, resource, units, annotations, initialKnowledge] = await Promise.all([listStudyResources(), getStudyResource(id), listStudyUnits(id), listStudyAnnotations(id), getKnowledgeSnapshot()]);
  if (!resource) notFound();
  const unitId = search.unit ?? (units.some((unit) => unit.id === resource.lastUnitId) ? resource.lastUnitId : null) ?? units[0]?.id; if (!unitId) notFound();
  const unit = await getStudyUnit(unitId, id); if (!unit) notFound();
  const cards = await getProblemCards(unit.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []));
  const page = Number(search.page), seconds = Number(search.t);
  return <StudyWorkspace key={id} resources={resources} resource={resource} units={units} unit={unit} annotations={annotations} cards={cards} initialKnowledge={initialKnowledge} highlight={search.highlight} page={search.page && Number.isSafeInteger(page) && page > 0 && (!resource.pageCount || page <= resource.pageCount) ? page : undefined} video={search.video && /^[\w-]{11}$/.test(search.video) ? search.video : undefined} seconds={search.t && Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined} />;
}
