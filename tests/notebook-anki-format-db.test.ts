import { existsSync } from 'node:fs';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, it, vi } from 'vitest';
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !existsSync('.venv-anki/bin/python'))('keeps notebook formatting in the actual APKG package HTML', async () => {
  const { closeDb, db } = await import('../lib/db/client');
  const { recallCards } = await import('../lib/db/schema');
  const { eq } = await import('drizzle-orm');
  const { createRecallCard } = await import('../app/recall/actions');
  const { exportAnkiPackage } = await import('../lib/anki-package');
  const deck = 'Formatting::' + crypto.randomUUID();
  const directory = await mkdtemp(path.join(tmpdir(), 'leet-format-apkg-'));
  try {
    const answer = '- [x] Tested\n- [ ] Revisit\n\n| Approach | Cost |\n| --- | --- |\n| Hash map | O(n) |\n\n<span data-text-color="blue">Blue</span>\n\n> [!WARNING]\n>\n> Check retries.';
    expect(await createRecallCard({ id: crypto.randomUUID(), question: 'Explain', answer, deck, source: {}, presentation: { format: 'markdown', cloze: null } })).toMatchObject({ ok: true });
    const bytes = await exportAnkiPackage(deck, 'http://localhost:3000');
    await writeFile(path.join(directory, 'cards.apkg'), bytes);
    execFileSync('.venv-anki/bin/python', ['scripts/anki-package.py', 'import', path.join(directory, 'cards.apkg'), path.join(directory, 'cards.json')], { timeout: 30000 });
    const payload = JSON.parse(await readFile(path.join(directory, 'cards.json'), 'utf8'));
    const back: string = payload.cards[0].back;
    expect(back).toContain('type="checkbox"');
    expect(back).toContain('checked');
    expect(back).toContain('<table>');
    expect(back).toContain('Hash map');
    expect(back).toContain('data-text-color="blue"');
    expect(back).toContain('color:#93c5fd');
    expect(back).toContain('data-notebook-callout="warning"');
  } finally { await db.delete(recallCards).where(eq(recallCards.deck, deck)); await closeDb(); await rm(directory, { recursive: true, force: true }); }
}, 90000);
