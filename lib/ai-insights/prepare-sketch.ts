import { readDrawingScene } from '../excalidraw-scene';
import { MAX_ARTIFACT_BYTES, type InsightSubmit } from './contracts';
import { loadExcalidraw } from '../load-excalidraw';

/** Render the persisted scene with Excalidraw, including its embedded image files. */
export async function prepareInsightSketch(value: unknown): Promise<InsightSubmit['images']> {
  const scene = readDrawingScene(value);
  const { restoreElements, exportToBlob, getCommonBounds } = await loadExcalidraw();
  const elements = restoreElements(scene.elements as never, null).filter((element) => !element.isDeleted);
  if (!elements.length) throw new Error('No saved sketch. Choose a code-only review.');
  for (const element of elements) {
    if (element.type === 'image' && (!element.fileId || !scene.files[element.fileId]?.dataURL)) throw new Error('Saved sketch image bytes are missing. Choose a code-only review.');
  }
  const [x1, y1, x2, y2] = getCommonBounds(elements);
  const width = x2 - x1 + 48, height = y2 - y1 + 48;
  // Preserve readable labels instead of silently shrinking an arbitrarily large board.
  if (!Number.isFinite(width + height) || width > 4096 || height > 4096) throw new Error('This sketch is too large to review legibly. Use code-only review or save a more compact sketch.');
  await document.fonts.ready;
  const blob = await exportToBlob({ elements, files: scene.files, mimeType: 'image/png', exportPadding: 24, appState: { exportBackground: true, viewBackgroundColor: '#ffffff', exportWithDarkMode: false }, getDimensions: (w: number, h: number) => ({ width: w, height: h, scale: 1 }) });
  if (blob.size > MAX_ARTIFACT_BYTES) throw new Error('Saved sketch export exceeds 6 MB. Choose a code-only review.');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('Could not read the sketch export.')); reader.readAsDataURL(blob);
  });
  return [{ id: 'sketch-1', base64 }];
}
