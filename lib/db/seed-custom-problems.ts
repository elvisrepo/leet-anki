import { desc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { problems, topics, problemLists, problemListMemberships, problemDescriptions } from './schema';
import custom from '../../seed/custom-problems.json';

/** Add local catalog extensions without reseeding unrelated problems or progress. */
export async function seedCustomProblems<TSchema extends Record<string, unknown>>(db: PostgresJsDatabase<TSchema>) {
  return db.transaction(async tx => {
    const saved: { slug: string; id: number }[] = [];
    for (const p of custom.problems) {
      const [topic] = await tx.select().from(topics).where(eq(topics.slug, p.topic));
      if (!topic) throw new Error(`Missing topic: ${p.topic}. Seed the base catalog first.`);
      const difficulty = p.difficulty;
      if (difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') throw new Error('Invalid custom difficulty');
      const values: typeof problems.$inferInsert = { slug: p.slug, title: p.title, difficulty, topicId: topic.id, orderInTopic: p.order,
        leetcodeUrl: p.leetcodeUrl, neetcodeUrl: p.neetcodeUrl, isPremium: p.isPremium, patternTags: p.patternTags, description: p.description };
      const [problem] = await tx.insert(problems).values(values).onConflictDoUpdate({ target: problems.slug, set: values }).returning({ id: problems.id });
      await tx.insert(problemDescriptions).values({ problemId: problem.id, html: p.description, python3: p.python3 }).onConflictDoNothing();
      for (const slug of p.lists) {
        const [list] = await tx.select().from(problemLists).where(eq(problemLists.slug, slug));
        if (!list) throw new Error(`Missing list: ${slug}. Seed the base catalog first.`);
        const [last] = await tx.select({ position: problemListMemberships.position }).from(problemListMemberships).where(eq(problemListMemberships.listId, list.id)).orderBy(desc(problemListMemberships.position)).limit(1);
        await tx.insert(problemListMemberships).values({ listId: list.id, problemId: problem.id, position: (last?.position ?? 0) + 1 }).onConflictDoNothing();
      }
      saved.push({ slug: p.slug, id: problem.id });
    }
    return saved;
  });
}
