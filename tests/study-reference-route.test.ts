import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '../app/api/knowledge/study-reference/route';
import { getStudyResource, getStudyUnit } from '../lib/study-queries';
import { getProblemCards } from '../lib/queries';
vi.mock('../lib/study-queries', () => ({ getStudyUnit: vi.fn(), getStudyResource: vi.fn() }));
vi.mock('../lib/queries', () => ({ getProblemCards: vi.fn(async () => []) }));
const request = (id: string) => new Request(`http://localhost/api/knowledge/study-reference?id=${encodeURIComponent(id)}`);
beforeEach(() => vi.resetAllMocks());
describe('study reference endpoint', () => {
  it('validates the identity before reading any notes', async () => {
    for (const id of ['', 'note:other', 'study:../other', 'study:' + 'x'.repeat(81)]) expect((await GET(request(id))).status).toBe(400);
    expect(getStudyUnit).not.toHaveBeenCalled();
  });
  it('returns saved blocks and referenced problem cards without modifying reading progress', async () => {
    const blocks = [{ id: 'text', type: 'text', text: 'Backtracking' }, { id: 'problem', type: 'problem', problemId: 7 }];
    vi.mocked(getStudyUnit).mockResolvedValue({ id: 'unit-1', resourceId: 'dsa', title: 'Topic notes', blocks } as never);
    vi.mocked(getStudyResource).mockResolvedValue({ id: 'dsa', title: 'DSA', topicId: null } as never);
    vi.mocked(getProblemCards).mockResolvedValue([{ id: 7, title: 'Example' }] as never);
    const response = await GET(request('study:unit-1'));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ title: 'DSA · Topic notes', href: '/study/dsa?unit=unit-1', topicHref: '/study/dsa?unit=unit-1', blocks, cards: [{ id: 7, title: 'Example' }] });
    expect(getProblemCards).toHaveBeenCalledWith([7]);
  });
  it('does not preview missing notes or notes within a deleted topic', async () => {
    vi.mocked(getStudyUnit).mockResolvedValue(null);
    expect((await GET(request('study:missing'))).status).toBe(404);
    vi.mocked(getStudyUnit).mockResolvedValue({ id: 'unit', resourceId: 'material', blocks: [] } as never);
    vi.mocked(getStudyResource).mockResolvedValueOnce({ id: 'material', topicId: 'deleted-topic' } as never).mockResolvedValueOnce(null);
    expect((await GET(request('study:unit'))).status).toBe(404);
    expect(getProblemCards).not.toHaveBeenCalled();
  });
  it('links material notes to their parent topic and reports load failures', async () => {
    vi.mocked(getStudyUnit).mockResolvedValue({ id: 'unit', resourceId: 'material', title: 'Notes', blocks: [] } as never);
    vi.mocked(getStudyResource).mockResolvedValueOnce({ id: 'material', title: 'Book', topicId: 'dsa' } as never).mockResolvedValueOnce({ id: 'dsa' } as never);
    vi.mocked(getProblemCards).mockResolvedValue([]);
    expect(await (await GET(request('study:unit'))).json()).toMatchObject({ href: '/study/material?unit=unit&notes=material', topicHref: '/study/dsa' });
    vi.mocked(getStudyUnit).mockRejectedValue(new Error('offline'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try { expect((await GET(request('study:unit'))).status).toBe(500); } finally { log.mockRestore(); }
  });
});
