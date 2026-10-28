import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const python = path.join(process.cwd(), '.venv-anki', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
it.skipIf(!existsSync(python))('round-trips a native Basic and Cloze package with an embedded image using the real Anki backend', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'leetanki-apkg-test-'));
  try {
    const input = path.join(dir, 'input.json'), archive = path.join(dir, 'deck.apkg'), output = path.join(dir, 'output.json');
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=', 'base64');
    const cards = [{ id: crypto.randomUUID(), deck: 'DDIA::Replication', front: '<b>Why replicate?</b>', back: '<img src="diagram.png">Availability', cloze: false, tags: ['ddia'], source: 'http://localhost:3000/notes/one', appData: { id: 'one', front: '<b>Why replicate?</b>', back: '<img src="diagram.png">Availability' } }, { id: crypto.randomUUID(), deck: 'DDIA::Replication', front: 'The capital is {{c1::Paris}}', back: 'France', cloze: true, tags: [], appData: { id: 'two', front: 'The capital is {{c1::Paris}}', back: 'France' } }];
    writeFileSync(input, JSON.stringify({ cards, media: [{ name: 'diagram.png', bytes: image.toString('base64') }] }));
    execFileSync(python, ['scripts/anki-package.py', 'export', input, archive], { timeout: 30000 });
    expect(readFileSync(archive).subarray(0, 2).toString()).toBe('PK');
    execFileSync(python, ['scripts/anki-package.py', 'import', archive, output], { timeout: 30000 });
    const data = JSON.parse(readFileSync(output, 'utf8'));
    expect(data.cards).toHaveLength(2); expect(data.cards.some((c: { cloze: number }) => c.cloze === 1)).toBe(true);
    expect(data.cards.every((c: { deck: string }) => c.deck === 'DDIA::Replication')).toBe(true);
    expect(data.cards.find((c: { cloze: number | null }) => !c.cloze).front).toContain('Why replicate?');
    expect(data.media.find((m: { name: string }) => m.name === 'diagram.png').bytes).toBe(image.toString('base64'));
    expect(data.cards.every((c: { appData: unknown }) => c.appData)).toBe(true);
    const second = path.join(dir,'again.apkg');
    execFileSync(python, ['scripts/anki-package.py','export',input,second],{timeout:30000});
    const count = execFileSync(python,['-c',`
import sys,os
from anki.collection import Collection, ImportAnkiPackageRequest
c=Collection(os.path.join(sys.argv[1],'repeated.anki2'))
for file in sys.argv[2:]:c.import_anki_package(ImportAnkiPackageRequest(package_path=file))
print(len(c.find_cards('')))
c.close()
`,dir,archive,second],{encoding:'utf8',timeout:30000});
    expect(count.trim()).toBe('2');

  } finally { rmSync(dir, { recursive: true, force: true }); }
});
