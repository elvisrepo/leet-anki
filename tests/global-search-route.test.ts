import { beforeEach, describe, expect, it, vi } from 'vitest';
const { ids, results } = vi.hoisted(() => ({ ids: vi.fn(), results: vi.fn() }));
vi.mock('../lib/knowledge-index', () => ({ searchKnowledge: ids }));
vi.mock('../lib/global-search-storage', () => ({ searchEverything: results }));
import { GET } from '../app/api/knowledge/search/route';
beforeEach(() => { vi.resetAllMocks(); });
describe('knowledge search API', () => {
  it('preserves ID-only callers and returns bounded switcher results only when requested', async () => {
    ids.mockResolvedValue(['note:one']); results.mockResolvedValue([{ id:'note:one', title:'One' }]);
    expect(await (await GET(new Request('http://localhost/api/knowledge/search?q=one'))).json()).toEqual(['note:one']);
    expect(results).not.toHaveBeenCalled();
    const response = await GET(new Request('http://localhost/api/knowledge/search?details=1&q=one'));
    expect(await response.json()).toEqual([{id:'note:one',title:'One'}]); expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
  it('rejects oversized queries before reading the index and reports search errors', async () => {
    expect((await GET(new Request('http://localhost/api/knowledge/search?q='+ 'a'.repeat(2001)))).status).toBe(400); expect(ids).not.toHaveBeenCalled(); expect(results).not.toHaveBeenCalled();
    results.mockRejectedValue(new Error('Unavailable')); const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    try { expect((await GET(new Request('http://localhost/api/knowledge/search?details=1'))).status).toBe(500); } finally {log.mockRestore();}
  });
});
