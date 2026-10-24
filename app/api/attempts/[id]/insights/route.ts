import { enqueueInsight, getInsightSource, insightsAvailability, listInsights } from '@/lib/ai-insights/queries';
import { checkInsightOrigin, insightHttpError, parseAttemptId, readInsightBody } from '@/lib/ai-insights/http';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ id: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const id = parseAttemptId((await context.params).id);
    const [reviews, availability] = await Promise.all([listInsights(id), insightsAvailability()]);
    let source, preparationError;
    if (new URL(request.url).searchParams.has('prepare')) {
      try { source = await getInsightSource(id); } catch (error) { preparationError = error instanceof Error ? error.message : 'Saved solution unavailable'; }
    }
    return Response.json({ reviews, availability, source, preparationError }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return insightHttpError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    checkInsightOrigin(request);
    const review = await enqueueInsight(parseAttemptId((await context.params).id), await readInsightBody(request));
    return Response.json({ review }, { status: 202 });
  } catch (error) { return insightHttpError(error); }
}
