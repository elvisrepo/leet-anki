import { describe, expect, it } from 'vitest';
import { drawingScene, readDrawingScene } from '../lib/excalidraw-scene';
import { validateBlocks, MAX_BOARD_BYTES } from '../lib/journal';

describe('portable drawing image payloads', () => {
  it('loads existing element-only scenes and empty boards', () => {
    expect(readDrawingScene({ elements: [{ id: 'old-shape' }] })).toMatchObject({ elements: [{ id: 'old-shape' }], files: {} });
    expect(readDrawingScene(null)).toMatchObject({ elements: [], files: {} });
  });
  it('retains image bytes and references through JSON serialization and block validation', () => {
    const scene = readDrawingScene({ elements: [{ id: 'image', type: 'image', fileId: 'file' }], files: {
      file: { id: 'file', mimeType: 'image/png', dataURL: 'data:image/png;base64,AAEC', created: 1 },
    } });
    const block = { id: 'board', type: 'board' as const, scene };
    const result = validateBlocks(JSON.parse(JSON.stringify([block])));
    expect(result).toEqual({ ok: true, blocks: [block] });
    expect(readDrawingScene(JSON.parse(JSON.stringify(scene))).files.file.dataURL).toBe('data:image/png;base64,AAEC');
    // A late files-only update must differ even if the element array is unchanged.
    expect(JSON.stringify(drawingScene(scene.elements, {}))).not.toBe(JSON.stringify(scene));
  });
  it('counts embedded image data toward the existing board size limit', () => {
    const scene = { elements: [], files: { large: { dataURL: 'x'.repeat(MAX_BOARD_BYTES) } } };
    const result = validateBlocks([{ id: 'b', type: 'board', scene }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('4MB board limit');
  });
});
