import { JournalWorkspace } from '@/components/journal-workspace';
import { listJournalEntries, getSettings } from '@/lib/queries';
import { getKnowledgeSnapshot } from '@/lib/knowledge-queries';
import { todayInTz } from '@/lib/dates';
export const dynamic = 'force-dynamic';
export default async function JournalLayout({ children }: { children: React.ReactNode }) {
  const [entries, settings, knowledge] = await Promise.all([listJournalEntries(), getSettings(), getKnowledgeSnapshot()]);
  return <JournalWorkspace initialEntries={entries} initialKnowledge={knowledge} today={todayInTz(settings.timezone)}>{children}</JournalWorkspace>;
}
