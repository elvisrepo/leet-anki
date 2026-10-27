import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { finalizeRecordingWebm } from '../lib/recording-webm';

// The installed metadata writer uses FileReader, supplied by browsers.
beforeEach(() => vi.stubGlobal('FileReader', class {
  result: ArrayBuffer | null = null;
  onloadend?: () => void;
  readAsArrayBuffer(blob: Blob) { void blob.arrayBuffer().then((value) => { this.result = value; this.onloadend?.(); }); }
}));
afterEach(() => vi.unstubAllGlobals());

const header = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x80]);
const segment = new Uint8Array([0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255]);
const info = new Uint8Array([0x15, 0x49, 0xa9, 0x66, 0x87, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40]);
const cluster = new Uint8Array([0x1f, 0x43, 0xb6, 0x75, 255, 0xe7, 0x81, 0, 0xa3, 0x85, 0x81, 0, 0, 0x80, 42]);

describe('bounded WebM duration finalization', () => {
  it('uses the existing duration writer while preserving encoded clusters byte-for-byte', async () => {
    const blob = new Blob([header, segment, info, cluster], { type: 'video/webm' });
    const result = await finalizeRecordingWebm(blob, 12345);
    const bytes = new Uint8Array(await result.arrayBuffer());
    expect(new Uint8Array(await result.slice(-cluster.length).arrayBuffer())).toEqual(cluster);
    const durationIndex = bytes.findIndex((byte, index) => byte === 0x44 && bytes[index + 1] === 0x89);
    expect(durationIndex).toBeGreaterThan(0);
    expect(new DataView(bytes.buffer).getFloat64(durationIndex + 3, false)).toBe(12345);
    // The parent remains an open-ended streaming Segment, not a finite header
    // that incorrectly excludes its reattached unknown-size clusters.
    const sizeStart = header.length + 4;
    let mask = 128, length = 1;
    while (!(bytes[sizeStart] & mask)) { mask >>= 1; length++; }
    expect(bytes[sizeStart] & (mask - 1)).toBe(mask - 1);
    expect([...bytes.slice(sizeStart + 1, sizeStart + length)].every((byte) => byte === 255)).toBe(true);
  });
  it('does not read a whole large recording into an ArrayBuffer', async () => {
    class LargeRecording extends Blob {
      override get size() { return 400_000_000; }
      override arrayBuffer(): Promise<ArrayBuffer> { throw new Error('Whole-file read is forbidden'); }
    }
    const blob = new LargeRecording([header, segment, info, cluster], { type: 'video/webm' });
    const result = await finalizeRecordingWebm(blob, 1000);
    expect(result).not.toBe(blob);
    expect(new Uint8Array(await result.slice(-cluster.length).arrayBuffer())).toEqual(cluster);
    const unfamiliar = new LargeRecording(['unfamiliar container'], { type: 'video/webm' });
    expect(await finalizeRecordingWebm(unfamiliar, 1000)).toBe(unfamiliar);
  });
  it('leaves other formats unchanged', async () => {
    const mp4 = new Blob(['mp4'], { type: 'video/mp4' });
    expect(await finalizeRecordingWebm(mp4, 1000)).toBe(mp4);
  });
});
