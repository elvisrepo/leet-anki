'use client';
import { SourceControls } from './source-focus';
import { RecallCreateButton } from '../recall/create';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { AnnotationPlugin, AnnotationScope, AnnotationTransferItem, DocumentManagerPlugin, ScrollPlugin, ScrollScope, ZoomPlugin, ViewportPlugin, SelectionPlugin, SelectionScope, PDFViewerConfig, EmbedPdfContainer, PluginRegistry, AnnotationEvent } from '@embedpdf/react-pdf-viewer';
import { readView, viewWriter, isPdfView, isPdfZoom, type PdfView } from '@/lib/view-preferences';
import { initializePdf, removeStudyAnnotation, saveStudyAnnotation } from '@/app/study/actions';
import type { StudyResource, StudyUnit, StudyAnnotation } from '@/lib/study';
export interface PdfReaderHandle { flush: () => Promise<boolean>; jump: (page: number, annotation?: StudyAnnotation) => void; deleteAnnotation: (item: StudyAnnotation) => void }
interface Props { compact?: boolean; resource: StudyResource; unit: StudyUnit; annotations: StudyAnnotation[]; initialPage?: number; restoreView?: boolean; initialHighlight?: string; onPosition: (page: number) => void; onCitation: (text: string, page: number) => void; onAnnotation: (item: StudyAnnotation | null, id: string) => void; onInitialized: () => void }
export const StudyPdfReader = forwardRef<PdfReaderHandle, Props>(function StudyPdfReader(props, ref) {
  const container = useRef<HTMLDivElement>(null), scope = useRef<AnnotationScope | null>(null), scroll = useRef<ScrollScope | null>(null), selection = useRef<SelectionScope | null>(null);
  const latest = useRef(props);
  const navigation = useRef('');
  const viewReady = useRef(false);
  useEffect(() => { latest.current = props; }, [props]);
  const [ready, setReady] = useState(false), [error, setError] = useState(''), [selected, setSelected] = useState(''), [annotationStatus, setAnnotationStatus] = useState('Highlights autosave');
  const selectedRef = useRef(''), selectedPage = useRef(1), requestedPage = useRef<number | null>(null);
  const pending = useRef(new Map<string, { item: StudyAnnotation; deleted: boolean }>()), saving = useRef<Promise<boolean> | null>(null);
  const flush = useRef<() => Promise<boolean>>(async () => true);
  flush.current = () => {
    if (saving.current) return saving.current;
    if (!pending.current.size) return Promise.resolve(true);
    const run = async () => {
      setAnnotationStatus('Saving highlights…');
    try { while (pending.current.size) {
      const [id, entry] = pending.current.entries().next().value!;
      const result = entry.deleted ? await removeStudyAnnotation(entry.item.resourceId, id) : await saveStudyAnnotation(entry.item);
      if (!result.ok) throw new Error(result.error);
      if (pending.current.get(id) === entry) pending.current.delete(id);
    } setError(''); setAnnotationStatus('Highlights saved ✓'); return true; } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save highlights'); setAnnotationStatus('Highlight save failed'); return false; }
    };
    const work = run().finally(() => { saving.current = null; }); saving.current = work; return work;
  };

  useImperativeHandle(ref, () => ({
    flush: () => flush.current(),
    jump: (page, annotation) => {
      requestedPage.current = page; scroll.current?.scrollToPage({ pageNumber: page, behavior: 'instant' });
      const native = annotation?.data.annotation as { id?: string; pageIndex?: number } | undefined;
      if (native?.id && native.pageIndex !== undefined) scope.current?.selectAnnotation(native.pageIndex, native.id);
    },
    deleteAnnotation: (item) => {
      const native = item.data.annotation as { id?: string; pageIndex?: number } | undefined;
      if (native?.id && native.pageIndex !== undefined) scope.current?.deleteAnnotation(native.pageIndex, native.id);
    },
  }), []);
  useEffect(() => {
    let stopped = false, viewer: EmbedPdfContainer | undefined;
    const unsubscribes: (() => void)[] = [];
    const opened = new Set<string>();
    const zoomKey = `pdf-zoom:${props.resource.id}`;
    const zoomWriter = viewWriter<number>(zoomKey);
    const savedZoom = readView(zoomKey, isPdfZoom);
    const positions = new Map<string, ReturnType<typeof viewWriter<PdfView>>>();
    const saveViews = () => { zoomWriter.flush(); positions.forEach(writer => writer.flush()); };
    window.addEventListener('pagehide', saveViews);
    viewReady.current = false;
    const start = async () => {
      // Load the upstream viewer unchanged; its worker and WASM remain self-hosted beside it.
      const moduleUrl = '/pdf-reader/embedpdf.js';
      const viewerModule = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleUrl) as { default: { init: (config: PDFViewerConfig & { type: 'container'; target: HTMLElement }) => EmbedPdfContainer | undefined } };
      if (stopped || !container.current) return;
      viewer = viewerModule.default.init({ type: 'container', target: container.current, src: `/api/study/pdf/${props.resource.id}`, wasmUrl: new URL('/pdf-reader/pdfium.wasm', window.location.origin).href, theme: { preference: 'dark' }, tabBar: 'never', fontFallback: null, stamp: { defaultLibrary: false }, fonts: { ui: null, signature: null }, disabledCategories: ['redaction', 'annotation-stamp', 'annotation-signature', 'annotation-file-attachment', 'document-open', 'document-close', 'form', 'attachment'], annotations: { annotationAuthor: 'Me', deactivateToolAfterCreate: true } });
      if (!viewer) throw new Error('Could not start PDF reader');
      const registry = await viewer.registry;
      if (stopped) return;
      const manager = registry.getPlugin<DocumentManagerPlugin>('document-manager')?.provides();
      if (!manager) throw new Error('PDF reader did not initialize');
      const onOpen = async () => {
        const doc = manager.getActiveDocument(); if (!doc || opened.has(doc.id) || stopped) return; opened.add(doc.id);
        scope.current = registry.getPlugin<AnnotationPlugin>('annotation')?.provides().forDocument(doc.id) ?? null;
        const scrollApi = registry.getPlugin<ScrollPlugin>('scroll')?.provides();
        scroll.current = scrollApi?.forDocument(doc.id) ?? null;
        const zoom = registry.getPlugin<ZoomPlugin>('zoom')?.provides().forDocument(doc.id);
        const viewportApi = registry.getPlugin<ViewportPlugin>('viewport')?.provides();
        const viewport = viewportApi?.forDocument(doc.id);
        if (zoom) unsubscribes.push(zoom.onZoomChange(event => { if (viewReady.current) zoomWriter.save(event.newZoom); }));
        if (scroll.current) unsubscribes.push(scroll.current.onScroll(metrics => {
          if (!viewReady.current || !zoom) return;
          const page = metrics.pageVisibilityMetrics.find(item => item.pageNumber === metrics.currentPage);
          if (!page) return;
          const scale = zoom.getState().currentZoomLevel;
          const key = `pdf-position:${props.resource.id}:${latest.current.unit.id}`;
          let writer = positions.get(key);
          if (!writer) { writer = viewWriter<PdfView>(key); positions.set(key, writer); }
          writer.save({ page: page.pageNumber, x: page.original.pageX - page.viewportX / scale, y: page.original.pageY - page.viewportY / scale });
        }));
        const desiredPage = () => Math.min(doc.pageCount, latest.current.initialPage ?? (latest.current.unit.lastPage > 1 ? latest.current.unit.lastPage : latest.current.unit.pageStart ?? 1));
        requestedPage.current = desiredPage();
        let placed = false;
        const place = () => {
          if (placed || stopped) return;
          const size = viewport?.getMetrics();
          if (size && (size.clientWidth < 1 || size.clientHeight < 1)) return;
          placed = true;
          const current = latest.current;
          const saved = current.restoreView !== false && !current.initialHighlight ? readView(`pdf-position:${props.resource.id}:${current.unit.id}`, isPdfView) : null;
          const target = saved && saved.page <= doc.pageCount ? saved.page : desiredPage();
          navigation.current = `${current.unit.id}:${current.initialPage ?? ''}`;
          requestedPage.current = target;
          // Numeric startup zooms leave this viewer's initial layout gated. Apply
          // the saved scale after its automatic first layout has completed.
          if (savedZoom) zoom?.requestZoom(savedZoom);
          requestAnimationFrame(() => {
            if (stopped) return;
            // scrollToPage adds the viewer gap; visibility coordinates omit it.
            const gap = (viewportApi?.getViewportGap() ?? 0) / (zoom?.getState().currentZoomLevel ?? 1);
            scroll.current?.scrollToPage({ pageNumber: target, ...(saved && saved.page === target ? { pageCoordinates: { x: saved.x - gap, y: saved.y - gap }, alignX: 0, alignY: 0 } : {}), behavior: 'instant' });
            requestAnimationFrame(() => { if (!stopped) { viewReady.current = true; setReady(true); } });
          });
        };
        if (viewport) unsubscribes.push(viewport.onViewportChange(() => { if (scroll.current?.getMetrics().renderedPageIndexes.length) place(); }));
        if (scrollApi) unsubscribes.push(scrollApi.onLayoutReady((event) => { if (event.documentId === doc.id) place(); }));
        if (scroll.current?.getMetrics().renderedPageIndexes.length) place();
        selection.current = registry.getPlugin<SelectionPlugin>('selection')?.provides().forDocument(doc.id) ?? null;
        const restored = new Set<string>(), deleted = new Set<string>();
        const owners = new Map(latest.current.annotations.map((item) => [item.id, item]));
        const imports = latest.current.annotations.filter((item) => item.kind === 'annotation' && item.data.annotation).map((item) => {
          const data = { ...item.data.annotation as Record<string, unknown> };
          restored.add(item.id);
          for (const key of ['created', 'modified']) if (typeof data[key] === 'string') data[key] = new Date(data[key] as string);
          return { annotation: data } as unknown as AnnotationTransferItem;
        });
        scope.current?.importAnnotations(imports);
        if (scope.current) unsubscribes.push(scope.current.onAnnotationEvent((event: AnnotationEvent) => {
          if (event.type === 'loaded' || (event.type === 'create' && restored.has(event.annotation.id) && !deleted.has(event.annotation.id))) return;
          if (event.type === 'delete') deleted.add(event.annotation.id);
          if (event.type === 'create') { deleted.delete(event.annotation.id); restored.delete(event.annotation.id); }
          const existing = owners.get(event.annotation.id) ?? latest.current.annotations.find((item) => item.id === event.annotation.id);
          const annotation = event.annotation;
          const text = existing?.text || ('segmentRects' in annotation ? selectedRef.current : '') || annotation.contents || '';
          const nativeColor = (annotation as { strokeColor?: string; color?: string }).strokeColor ?? (annotation as { color?: string }).color;
          const item: StudyAnnotation = { id: annotation.id, resourceId: props.resource.id, unitId: existing?.unitId ?? latest.current.unit.id, page: annotation.pageIndex + 1, text, comment: annotation.contents && annotation.contents !== text ? annotation.contents : '', color: nativeColor && /^#[a-f\d]{6}$/i.test(nativeColor) ? nativeColor : '#facc15', kind: 'annotation', data: { annotation: JSON.parse(JSON.stringify(annotation)) }, createdAt: existing?.createdAt ?? new Date().toISOString() };
          owners.set(item.id, item);
          latest.current.onAnnotation(event.type === 'delete' ? null : item, item.id);
          pending.current.set(item.id, { item, deleted: event.type === 'delete' }); void flush.current();
        }));
        if (scroll.current) unsubscribes.push(scroll.current.onPageChange((event) => { if (requestedPage.current !== null && requestedPage.current !== event.pageNumber) return; requestedPage.current = null; latest.current.onPosition(event.pageNumber); }));
        if (selection.current) unsubscribes.push(selection.current.onSelectionChange(() => {
          void selection.current?.getSelectedText().toPromise().then((text) => { if (!stopped) { const value = text.join('\n').trim(); selectedRef.current = value; if (value) selectedPage.current = (selection.current?.getFormattedSelection()[0]?.pageIndex ?? 0) + 1; setSelected(value); } }).catch(() => {});
        }));
        const selectedAnnotation = latest.current.annotations.find((item) => item.id === latest.current.initialHighlight);
        const selectedNative = selectedAnnotation?.data.annotation as { id?: string; pageIndex?: number } | undefined;
        if (selectedNative?.id && selectedNative.pageIndex !== undefined) scope.current?.selectAnnotation(selectedNative.pageIndex, selectedNative.id);
        if (!latest.current.resource.outlineImported) {
          const outline: { title: string; page: number; parent: number | null }[] = [];
          try {
            const bookmarks = await registry.getEngine().getBookmarks(doc).toPromise();
            const walk = (items: typeof bookmarks.bookmarks, parent: number | null) => { for (const item of items) { let next = parent; const destination = item.target?.type === 'destination' ? item.target.destination : item.target?.type === 'action' && 'destination' in item.target.action ? item.target.action.destination : null; if (destination && outline.length < 1000) { next = outline.length; outline.push({ title: item.title, page: destination.pageIndex + 1, parent }); } if (item.children) walk(item.children, next); } }; walk(bookmarks.bookmarks, null);
          } catch { /* A PDF without an outline can be organized manually. */ }
          if (!stopped) { const result = await initializePdf(props.resource.id, doc.pageCount, outline); if (result.ok) latest.current.onInitialized(); else setError(result.error); }
        }
      };
      unsubscribes.push(manager.onDocumentOpened(() => { void onOpen().catch((failure) => setError(String(failure))); }));
      unsubscribes.push(manager.onDocumentError(() => setError('Could not open this PDF. Check the file or enter its password in the reader.')));
      await onOpen();
    };
    void start().catch((failure) => { if (!stopped) setError(failure instanceof Error ? failure.message : 'Could not load PDF'); });
    return () => { stopped = true; viewReady.current = false; window.removeEventListener('pagehide', saveViews); saveViews(); unsubscribes.forEach((unsubscribe) => unsubscribe()); viewer?.remove(); scope.current = null; scroll.current = null; selection.current = null; void flush.current(); };
    // The source document remains mounted while its chapter and notes change.
  }, [props.resource.id]);
  useEffect(() => {
    const key = `${props.unit.id}:${props.initialPage ?? ''}`;
    if (!ready || navigation.current === key) return;
    navigation.current = key;
    viewReady.current = false;
    const page = props.initialPage ?? (props.unit.lastPage > 1 ? props.unit.lastPage : props.unit.pageStart ?? 1);
    requestedPage.current = page;
    scroll.current?.scrollToPage({ pageNumber: page, behavior: 'instant' });
    const frame = requestAnimationFrame(() => { viewReady.current = true; });
    return () => cancelAnimationFrame(frame);
  }, [props.unit.id, props.initialPage, ready, props.unit.lastPage, props.unit.pageStart]);
  useEffect(() => { if (!ready || !props.initialHighlight) return; const item = latest.current.annotations.find((annotation) => annotation.id === props.initialHighlight); const native = item?.data.annotation as { id?: string; pageIndex?: number } | undefined; if (native?.id && native.pageIndex !== undefined) scope.current?.selectAnnotation(native.pageIndex, native.id); }, [props.initialHighlight, ready]);
  return <div className="flex h-full min-h-0 flex-col" data-testid="study-pdf-reader"><SourceControls className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-panel-border px-3 py-1.5"><div>{!props.compact && <p className="text-[11px] text-muted">Select text to highlight or send it to your notes.</p>}<p role="status" className="text-[10px] text-muted">{annotationStatus}</p></div><div className="flex flex-wrap items-center gap-2"><RecallCreateButton disabled={!selected} source={{ studyUnitId: props.unit.id }} prepareSource={() => ({ studyUnitId: props.unit.id, page: selectedPage.current })} initialAnswer={selected} /><button type="button" disabled={!selected} onMouseDown={(event) => event.preventDefault()} onClick={() => latest.current.onCitation(selected, selectedPage.current)} className="rounded bg-accent/15 px-2 py-1 text-xs text-accent disabled:opacity-40">{props.compact ? 'Note selection' : 'Send selection to notes'}</button></div></SourceControls>{error && <div role="alert" className="flex flex-wrap gap-2 px-3 py-2 text-xs text-rose-300"><span>{error}</span>{pending.current.size > 0 && <button type="button" onClick={() => void flush.current()} className="underline">Retry annotation saves</button>}</div>}<div ref={container} className="min-h-0 flex-1" /></div>;
});
export type StudyPdfRegistry = PluginRegistry;
