import fixWebmDuration from 'fix-webm-duration';

type Element = { id: number; sizeOffset: number; sizeLength: number; start: number; end: number };
function integer(bytes: Uint8Array, offset: number, id = false) {
  const first = bytes[offset];
  if (!first) return null;
  let mask = 128, length = 1;
  while (!(first & mask)) { mask >>= 1; length++; }
  if (length > (id ? 4 : 8) || offset + length > bytes.length) return null;
  let value = id ? first : first & (mask - 1), unknown = !id && value === mask - 1;
  for (let i = 1; i < length; i++) { value = value * 256 + bytes[offset + i]; unknown &&= bytes[offset + i] === 255; }
  if (!unknown && !Number.isSafeInteger(value)) return null;
  return { value: unknown ? Infinity : value, length };
}
function element(bytes: Uint8Array, offset: number): Element | null {
  const id = integer(bytes, offset, true);
  if (!id) return null;
  const sizeOffset = offset + id.length, size = integer(bytes, sizeOffset);
  if (!size) return null;
  const start = sizeOffset + size.length;
  return { id: id.value, sizeOffset, sizeLength: size.length, start, end: start + size.value };
}
function segment(bytes: Uint8Array) {
  const header = element(bytes, 0);
  if (header?.id !== 0x1a45dfa3 || header.end >= bytes.length) return null;
  const result = element(bytes, header.end);
  return result?.id === 0x18538067 ? result : null;
}

/** Reuse the installed duration writer on metadata only. Keep large encoded
 * clusters as Blob slices instead of decoding/copying a 500 MB recording in JS. */
export async function finalizeRecordingWebm(blob: Blob, durationMs: number): Promise<Blob> {
  if (!blob.type.startsWith('video/webm')) return blob;
  try {
    const prefix = new Uint8Array(await blob.slice(0, 2_000_000).arrayBuffer());
    const container = segment(prefix);
    if (container) {
      let offset = container.start;
      while (offset < prefix.length) {
        const child = element(prefix, offset);
        if (!child || child.id === 0x114d9b74 || child.id === 0x1c53bb6b) break; // Indexed files need a full remux, not shifted metadata.
        if (child.id === 0x1f43b675) {
          const patched = await fixWebmDuration(blob.slice(0, offset, blob.type), durationMs, { logger: false });
          const header = new Uint8Array(await patched.arrayBuffer()), updated = segment(header);
          if (!updated) break;
          // Streaming clusters have unknown sizes. Their containing Segment
          // must remain open-ended when the untouched tail is reattached.
          header[updated.sizeOffset] = (1 << (9 - updated.sizeLength)) - 1;
          header.fill(255, updated.sizeOffset + 1, updated.start);
          return new Blob([header, blob.slice(offset)], { type: blob.type });
        }
        if (!Number.isFinite(child.end) || child.end <= offset) break;
        offset = child.end;
      }
    }
  } catch { /* Preserve playable bytes if a browser uses an unfamiliar layout. */ }
  return blob.size <= 150_000_000 ? fixWebmDuration(blob, durationMs, { logger: false }) : blob;
}
