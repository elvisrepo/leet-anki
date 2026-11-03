import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { problemLists, problemListMemberships, problems } from './schema';
import catalog from '../../seed/problem-lists.json';
import custom from '../../seed/custom-problems.json';

/** Idempotent catalog sync. Never touches canonical problems or user progress. */
export async function seedProblemLists<TSchema extends Record<string, unknown>>(db: PostgresJsDatabase<TSchema>) {
  await db.transaction(async (tx) => {
    const rows = await tx.select({ id: problems.id, slug: problems.slug }).from(problems);
    const ids = new Map(rows.map((row) => [row.slug, row.id]));
    for (const list of catalog.lists) {
      const slugs = [...new Set([...list.problems, ...custom.problems.filter(p => p.lists.includes(list.slug) && ids.has(p.slug)).map(p => p.slug)])];
      const memberships = slugs.map((slug, index) => {
        const problemId = ids.get(slug);
        if (!problemId) throw new Error(`Unknown problem in ${list.slug}: ${slug}`);
        return { problemId, position: index + 1 };
      });
      const [row] = await tx.insert(problemLists).values({ slug: list.slug, name: list.name })
        .onConflictDoUpdate({ target: problemLists.slug, set: { name: list.name } })
        .returning({ id: problemLists.id });
      // Replace only catalog membership metadata; problem IDs and progress are stable.
      await tx.delete(problemListMemberships).where(eq(problemListMemberships.listId, row.id));
      if (memberships.length) {
        await tx.insert(problemListMemberships).values(memberships.map((m) => ({ listId: row.id, ...m })));
      }
    }
  });
}
