import { CardsWorkspace } from '@/components/recall/workspace';
export const metadata = { title: 'Cards' };
export default async function CardsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) { const params = await searchParams; return <CardsWorkspace initialView={params.view === 'study' ? 'study' : 'decks'} />; }
