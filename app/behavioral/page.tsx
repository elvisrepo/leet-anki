import { BehavioralLibrary } from '@/components/behavioral/library';
import { listBehavioralAttempts, listBehavioralQuestions, listBehavioralStories } from '@/lib/behavioral/queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Behavioral practice' };
export default async function BehavioralPage() {
  const [stories, questions, attempts] = await Promise.all([listBehavioralStories(), listBehavioralQuestions(), listBehavioralAttempts()]);
  return <BehavioralLibrary stories={stories} questions={questions} attempts={attempts} />;
}
