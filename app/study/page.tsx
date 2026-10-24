import { StudyWorkspace } from '@/components/study/study-workspace';
import { listStudyResources } from '@/lib/study-queries';
import { getKnowledgeSnapshot } from '@/lib/knowledge-queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Study' };
export default async function StudyPage() { const [resources, initialKnowledge] = await Promise.all([listStudyResources(), getKnowledgeSnapshot()]); return <StudyWorkspace resources={resources} initialKnowledge={initialKnowledge} />; }
