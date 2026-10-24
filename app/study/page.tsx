import { StudyLibrary } from '@/components/study/study-library';
import { getStudyResumeTargets, listStudyResources } from '@/lib/study-queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Study' };
export default async function StudyPage() {
  const [resources, targets] = await Promise.all([listStudyResources(), getStudyResumeTargets()]);
  return <StudyLibrary resources={resources} targets={targets} />;
}
