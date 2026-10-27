import { notFound } from 'next/navigation';
import { NoteDocumentProvider } from '@/components/note-document-context';
import { BehavioralPractice } from '@/components/behavioral/practice';
import { getBehavioralQuestion, getBehavioralStory, listBehavioralStories, listBehavioralAttempts } from '@/lib/behavioral/queries';
import { getProblemCards } from '@/lib/queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Rehearse your answer' };
export default async function PracticePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ story?: string }> }) {
  const [{ id }, search] = await Promise.all([params, searchParams]);
  const [question, stories, attempts, item] = await Promise.all([getBehavioralQuestion(id), listBehavioralStories(), listBehavioralAttempts(id), search.story ? getBehavioralStory(search.story) : null]);
  if (!question || search.story && !item) notFound();
  const workspace = <BehavioralPractice key={`${id}:${item?.note.id || ''}`} question={question} stories={stories} storyId={item?.note.id || null} attempts={attempts} />;
  if (!item) return workspace;
  const cards = await getProblemCards(item.note.blocks.flatMap((b) => b.type === 'problem' ? [b.problemId] : []));
  return <NoteDocumentProvider key={item.note.id} note={item.note} initialCards={cards}>{workspace}</NoteDocumentProvider>;
}
