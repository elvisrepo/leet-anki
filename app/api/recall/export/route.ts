import { listRecallCards } from '@/lib/recall-storage';
import { recallDeckName } from '@/lib/recall-decks';
import { exportRecallText } from '@/lib/recall-text-export';
export async function GET(request: Request) {
  const url = new URL(request.url), raw = url.searchParams.get('deck'), format = url.searchParams.get('format') ?? 'tsv';
  const deck = raw ? recallDeckName.safeParse(raw) : null;
  if ((deck && !deck.success) || !['csv', 'tsv'].includes(format)) return Response.json({ error: 'Invalid export options.' }, { status: 400 });
  const cards = await listRecallCards({ deck: deck?.success ? deck.data : undefined }, 20001);
  if (cards.length > 20000) return Response.json({ error: 'Export up to 20,000 cards at a time. Choose a deck.' }, { status: 400 });
  return new Response(exportRecallText(cards, format as 'csv' | 'tsv', url.origin), { headers: { 'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'text/tab-separated-values; charset=utf-8', 'Content-Disposition': `attachment; filename="recall-cards.${format}"`, 'Cache-Control': 'no-store' } });
}
