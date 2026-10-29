import { CardsWorkspace } from '@/components/recall/workspace';
export const metadata = { title: 'Cards' };
export default async function CardsPage({ searchParams }: { searchParams: Promise<{ view?: string; card?: string }> }) { const params = await searchParams; const view = ['study', 'browse', 'transfer'].includes(params.view || '') ? params.view! : 'decks'; const card = params.card && /^[a-f0-9-]{36}$/i.test(params.card) ? params.card : undefined; return <CardsWorkspace key={`${view}:${card || ''}`} initialView={view} initialCard={card} />; }
