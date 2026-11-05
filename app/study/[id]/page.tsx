import { notFound } from 'next/navigation';
import { StudyWorkspace } from '@/components/study/study-workspace';
import { getStudyResource, getStudyUnit, getStudyNotesUnit, listStudyAnnotations, listStudyResources, listStudyUnits, listStudyTopicUnits, getStudyResumeTargets } from '@/lib/study-queries';
import { getKnowledgeSnapshot } from '@/lib/knowledge-queries';
import { getProblemCards } from '@/lib/queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Study material' };
export default async function StudyResourcePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ unit?: string; page?: string; t?: string; highlight?: string; video?: string; notes?: string; resume?: string }> }) {
  const { id } = await params, search = await searchParams;
  const [resources, resource, units, annotations, initialKnowledge, resumeTargets] = await Promise.all([listStudyResources(), getStudyResource(id), listStudyUnits(id), listStudyAnnotations(id), getKnowledgeSnapshot(), getStudyResumeTargets()]);
  if (!resource) notFound();
  const unitId = search.unit ?? (units.some((unit) => unit.id === resource.lastUnitId) ? resource.lastUnitId : null) ?? units[0]?.id; if (!unitId) notFound();
  const unit = await getStudyUnit(unitId, id); if (!unit) notFound();
  const topicId = resource.kind === 'topic' ? resource.id : resource.topicId;
  const topicUnits = topicId ? await listStudyTopicUnits(topicId) : units;
  const notesUnit = search.notes === 'material' && resource.kind !== 'topic' ? unit : await getStudyNotesUnit(resource, unit);
  const cards = await getProblemCards(notesUnit.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []));
  const page = Number(search.page), seconds = Number(search.t);
  const resumePage = search.resume === '1' && resource.kind === 'pdf' ? Math.max(unit.lastPage, unit.pageStart ?? 1) : undefined;
  const resumeSeconds = search.resume === '1' && resource.kind === 'youtube' ? unit.lastSeconds : undefined;
  return <StudyWorkspace key={`${id}:${notesUnit.id}`} resources={resources} resource={resource} resumeTargets={resumeTargets} units={units} topicUnits={topicUnits} unit={unit} notesUnit={notesUnit} annotations={annotations} cards={cards} initialKnowledge={initialKnowledge} highlight={search.highlight} restorePdfView={!search.page} page={search.page && Number.isSafeInteger(page) && page > 0 && (!resource.pageCount || page <= resource.pageCount) ? page : resumePage} video={search.video && /^[\w-]{11}$/.test(search.video) ? search.video : undefined} seconds={search.t && Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : resumeSeconds} />;
}
