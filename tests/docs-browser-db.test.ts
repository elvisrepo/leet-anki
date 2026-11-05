import { spawn } from 'node:child_process';
import { expect, it } from 'vitest';
it.skipIf(!process.env.KNOWLEDGE_ISOLATED_DB || !process.env.LEETANKI_DOCS_BROWSER)('provides searchable user guides with working anchors and responsive navigation', async () => {
  const result = await new Promise<{ code: number | null; output: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/check-docs.mjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; child.stdout.on('data', value => { output += value; process.stdout.write(value); }); child.stderr.on('data', value => { output += value; process.stderr.write(value); });
    child.once('error', reject); child.once('exit', code => resolve({ code, output }));
  });
  expect(result.output).toContain('Documentation browser checks passed'); expect(result.code).toBe(0);
}, 120000);
