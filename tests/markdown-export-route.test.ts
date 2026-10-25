import { beforeEach, describe, expect, it, vi } from 'vitest';
const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('../lib/markdown-export-storage', () => ({ createMarkdownExport: create, MarkdownExportError: class extends Error { constructor(message: string, public status = 500) { super(message); } } }));
import { GET } from '../app/api/export/markdown/route';
import { MarkdownExportError } from '../lib/markdown-export-storage';
beforeEach(() => vi.resetAllMocks());
describe('Markdown download API', () => {
  it('validates scope and IDs before loading any content', async () => {
    for (const query of ['kind=study', 'id=one', 'kind=journal&id=-1', 'kind=journal&id=1.2', 'kind=note&id=', 'kind=note&id='+'a'.repeat(101)]) expect((await GET(new Request('https://app.example/api/export/markdown?'+query))).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('returns a ZIP download with no-store and passes selection to the exporter', async () => {
    create.mockResolvedValue(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array([1,2,3])); controller.close(); } }));
    const response = await GET(new Request('https://app.example/api/export/markdown?kind=note&id=one'));
    expect(response.status).toBe(200); expect(response.headers.get('Content-Type')).toBe('application/zip'); expect(response.headers.get('Content-Disposition')).toContain('.zip'); expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(create).toHaveBeenCalledWith({ kind: 'note', id: 'one' }, 'https://app.example');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1,2,3]));
  });
  it('returns useful missing-document and incomplete-export errors before sending a ZIP', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(()=>{});
    try {
      create.mockRejectedValue(new MarkdownExportError('Document is in Trash.',404));
      const response = await GET(new Request('https://app.example/api/export/markdown?kind=note&id=one')); expect(response.status).toBe(404); expect(await response.json()).toEqual({error:'Document is in Trash.'});
      create.mockRejectedValue(new Error('private database details'));
      const failure = await GET(new Request('https://app.example/api/export/markdown')); expect(failure.status).toBe(500); expect(JSON.stringify(await failure.json())).not.toContain('private database');
    } finally { log.mockRestore(); }
  });
});
