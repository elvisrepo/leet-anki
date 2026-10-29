import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/api/knowledge/search/route';
import { searchEverything } from '../lib/global-search-storage';
import { searchKnowledge } from '../lib/knowledge-index';
vi.mock('../lib/global-search-storage', () => ({ searchEverything: vi.fn(async () => []) }));
vi.mock('../lib/knowledge-index', () => ({ searchKnowledge: vi.fn(async () => ['note:fixture']) }));
afterEach(() => vi.clearAllMocks());
describe('unified search endpoint', () => {
  it('validates query size/types before searching and retains the original document-id endpoint', async () => {
    expect((await GET(new Request('http://localhost/api/knowledge/search?details=1&kind=constructor'))).status).toBe(400);
    expect((await GET(new Request('http://localhost/api/knowledge/search?details=1&q=' + 'x'.repeat(2001)))).status).toBe(400);
    expect(searchEverything).not.toHaveBeenCalled();
    const old = await GET(new Request('http://localhost/api/knowledge/search?q=needle'));
    expect(await old.json()).toEqual(['note:fixture']); expect(searchKnowledge).toHaveBeenCalledWith('needle');
    const result = await GET(new Request('http://localhost/api/knowledge/search?details=1&q=needle&kind=card'));
    expect(result.headers.get('cache-control')).toBe('no-store'); expect(searchEverything).toHaveBeenCalledWith('needle', 'card');
  });
});
