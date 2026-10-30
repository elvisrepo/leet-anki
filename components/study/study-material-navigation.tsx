'use client';
import { continueStudy, studyMaterials, studyResumeHref, type StudyResumeSummary } from '@/lib/study-sequence';
import type { StudyResource } from '@/lib/study';

export function StudyMaterialNavigation({ resources, resource, targets, navigate }: { resources: StudyResource[]; resource: StudyResource; targets: StudyResumeSummary[]; navigate: (href: string) => Promise<void> }) {
  const materials = studyMaterials(resources, resource.kind === 'topic' ? resource.id : resource.topicId ?? null);
  if (resource.kind === 'topic') {
    const next = continueStudy(materials, targets); if (!next) return null;
    return <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/25 bg-accent/5 px-3 py-2" aria-label="Continue topic">
      <span className="min-w-0 text-xs"><span className="block font-medium text-white">{next.material.title}</span><span className="mt-0.5 block text-[11px] text-muted">{next.detail}</span></span>
      <button type="button" data-study-continue={next.material.id} onClick={() => void navigate(next.href)} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white">{next.label} →</button>
    </div>;
  }
  const index = materials.findIndex(item => item.id === resource.id), next = materials[index + 1];
  if (index < 0) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted" aria-label="Material sequence">
    <span>Material {index + 1} of {materials.length}</span>
    {next ? <button type="button" data-study-next={next.id} onClick={() => void navigate(studyResumeHref(next.id))} className="max-w-full rounded-lg border border-accent/30 px-3 py-2 text-left text-xs text-accent"><span className="block">Next material →</span><span className="mt-0.5 block max-w-64 truncate text-[11px] text-muted">{next.title}{next.completed ? ' · Completed' : ''}</span></button> : <span>Last material in this collection</span>}
  </div>;
}
