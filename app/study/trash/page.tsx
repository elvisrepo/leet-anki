import { getStudyTrash } from '@/lib/study-trash';
import { StudyTrash } from '@/components/study/study-trash';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Study Trash' };
export default async function StudyTrashPage() { return <StudyTrash trash={await getStudyTrash()} />; }
