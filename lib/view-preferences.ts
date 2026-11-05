/** Device-local viewer state, independent of notebook content and its save version. */
export function readView<T>(key: string, valid: (value: unknown) => value is T): T | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`leetanki:view:${key}`) ?? 'null');
    return valid(value) ? value : null;
  } catch { return null; }
}

export function viewWriter<T>(key: string) {
  let pending: T | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    clearTimeout(timer);
    if (pending === undefined) return;
    try { localStorage.setItem(`leetanki:view:${key}`, JSON.stringify(pending)); } catch { /* Storage may be unavailable; content saving still works. */ }
    pending = undefined;
  };
  return { save(value: T) { pending = value; clearTimeout(timer); timer = setTimeout(flush, 150); }, flush };
}

export interface DrawingView { x: number; y: number; zoom: number }
export function isDrawingView(value: unknown): value is DrawingView {
  if (!value || typeof value !== 'object') return false;
  const v = value as DrawingView;
  return Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.zoom) && v.zoom >= 0.1 && v.zoom <= 30;
}
export interface PdfView { page: number; x: number; y: number }
export function isPdfView(value: unknown): value is PdfView {
  if (!value || typeof value !== 'object') return false;
  const v = value as PdfView;
  return Number.isSafeInteger(v.page) && v.page > 0 && Number.isFinite(v.x) && Number.isFinite(v.y);
}
export function isPdfZoom(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value) && value >= 0.05 && value <= 100; }
