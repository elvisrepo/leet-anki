import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { attemptInsightArtifacts } from '@/lib/db/schema';
import { insightHttpError, parseInsightId } from '@/lib/ai-insights/http';
export const runtime = 'nodejs';
export async function GET(_request: Request, context: { params: Promise<{ id: string; image: string }> }) {
  try {
    const { id, image } = await context.params;
    const [row] = await db.select().from(attemptInsightArtifacts).where(and(eq(attemptInsightArtifacts.insightId, parseInsightId(id)), eq(attemptInsightArtifacts.id, image)));
    if (!row) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(row.bytes), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) { return insightHttpError(error); }
}
