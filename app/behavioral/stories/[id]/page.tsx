import { notFound } from 'next/navigation';
import { NoteDocumentProvider } from '@/components/note-document-context';
import { BehavioralStoryEditor } from '@/components/behavioral/story';
import { getBehavioralStory, listBehavioralQuestions } from '@/lib/behavioral/queries';
import { getProblemCards } from '@/lib/queries';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Develop your story' };
export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const [item, questions] = await Promise.all([getBehavioralStory(id), listBehavioralQuestions(true)]);
  if (!item) notFound();
  const cards = await getProblemCards(item.note.blocks.flatMap((block) => block.type === 'problem' ? [block.problemId] : []));
  return <NoteDocumentProvider key={id} note={item.note} initialCards={cards}><BehavioralStoryEditor story={item.story} questions={questions} /></NoteDocumentProvider>;
}
