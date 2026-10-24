import { cancelOrDeleteInsight, getInsight } from '@/lib/ai-insights/queries';
import { checkInsightOrigin, insightHttpError, parseInsightId } from '@/lib/ai-insights/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const review = await getInsight(parseInsightId((await context.params).id));
    return review ? Response.json({ review }, { headers: { 'Cache-Control': 'no-store' } }) : Response.json({ error: 'Review not found' }, { status: 404 });
  } catch (error) { return insightHttpError(error); }
}
export async function DELETE(request: Request, context: Context) {
  try { checkInsightOrigin(request); await cancelOrDeleteInsight(parseInsightId((await context.params).id)); return Response.json({ ok: true }); }
  catch (error) { return insightHttpError(error); }
}
