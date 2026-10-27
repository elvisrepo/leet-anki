import { describe, expect, it } from 'vitest';
import { recordingResponse } from '../lib/recording-response';
const recording = { fileName: null, mimeType: 'audio/webm', bytes: Buffer.from([1, 2, 3, 4, 5]) };
describe('shared replay response', () => {
  it('preserves suffix ranges, HEAD, downloads and invalid-range handling', async () => {
    const suffix = await recordingResponse(new Request('http://localhost/replay', { headers: { range: 'bytes=-2' } }), recording, 'attempt-replay-1');
    expect(suffix.status).toBe(206); expect(suffix.headers.get('content-range')).toBe('bytes 3-4/5');
    expect(Array.from(new Uint8Array(await suffix.arrayBuffer()))).toEqual([4, 5]);
    const head = await recordingResponse(new Request('http://localhost/replay?download=1'), recording, 'attempt-replay-1', true);
    expect(head.headers.get('content-length')).toBe('5'); expect(head.headers.get('content-disposition')).toContain('attempt-replay-1.webm'); expect((await head.arrayBuffer()).byteLength).toBe(0);
    const invalid = await recordingResponse(new Request('http://localhost/replay', { headers: { range: 'bytes=99-100' } }), recording, 'attempt-replay-1');
    expect(invalid.status).toBe(416); expect(invalid.headers.get('content-range')).toBe('bytes */5');
  });
});
