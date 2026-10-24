import type { BinaryFiles } from '@excalidraw/excalidraw/types';

/** Portable Excalidraw payload. Image elements reference bytes in `files`. */
export interface DrawingScene {
  type: 'excalidraw';
  version: 2;
  source: 'leetanki';
  elements: readonly unknown[];
  files: BinaryFiles;
}
export function drawingScene(elements: readonly unknown[], files: BinaryFiles = {}): DrawingScene {
  return { type: 'excalidraw', version: 2, source: 'leetanki', elements, files };
}
/** Older saved scenes contain only elements and remain readable. */
export function readDrawingScene(value: unknown): DrawingScene {
  const scene = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return drawingScene(Array.isArray(scene.elements) ? scene.elements : [],
    scene.files && typeof scene.files === 'object' && !Array.isArray(scene.files) ? scene.files as BinaryFiles : {});
}
