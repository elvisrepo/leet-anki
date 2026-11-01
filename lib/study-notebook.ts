import { fromMarkdown } from 'mdast-util-from-markdown';
import type { JournalBlock } from './journal';
import { studyHref, type StudyResource } from './study';
export interface StudyNoteSource { resourceId: string; unitId?: string; page?: number; seconds?: number; videoId?: string; href: string; label: string }
export function studyNoteSources(text: string, resources: StudyResource[]): StudyNoteSource[] {
  const ids = new Set(resources.map(resource => resource.id)), result: StudyNoteSource[] = [];
  const visit = (node: { type: string; url?: string; children?: unknown[] }) => {
    if (['code', 'inlineCode', 'html'].includes(node.type)) return;
    if (node.type === 'link' && node.url?.startsWith('/study/')) {
      try {
        const url = new URL(node.url, 'http://study.local'), resourceId = decodeURIComponent(url.pathname.slice(7));
        if (ids.has(resourceId)) {
          const page = Number(url.searchParams.get('page')), seconds = Number(url.searchParams.get('t'));
          const resource = resources.find(item => item.id === resourceId)!;
          result.push({ resourceId, unitId: url.searchParams.get('unit') ?? undefined, page: url.searchParams.has('page') && Number.isSafeInteger(page) && page > 0 ? page : undefined, seconds: url.searchParams.has('t') && Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : undefined, ...(/^[A-Za-z0-9_-]{11}$/.test(url.searchParams.get('video') ?? '') ? { videoId: url.searchParams.get('video')! } : {}), href: node.url, label: resource.title });
        }
      } catch { /* Ordinary Markdown links retain their existing renderer. */ }
    }
    for (const child of node.children ?? []) visit(child as Parameters<typeof visit>[0]);
  };
  visit(fromMarkdown(text)); return result;
}
export function quickStudyNote(text: string, resource: StudyResource, unitId: string, page: number, attach: boolean) {
  if (!attach) return text.trim();
  const label = resource.title.replace(/[\\[\]]/g, '\\$&');
  return `${text.trim()}\n\n[${label} · p.${page}](<${studyHref(resource.id, unitId, { page })}>)`;
}
export function blockLabel(block: JournalBlock) {
  if (block.title) return block.title;
  if (block.type === 'text') return block.text.replace(/[#>*_`\[\]]/g, '').split('\n').find(line => line.trim())?.slice(0, 80) || 'Rich text';
  if (block.type === 'code') return `${block.language} code`;
  return { board: 'Drawing', image: 'Image', embed: 'Video', problem: 'Linked problem' }[block.type];
}
export function videoTime(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  return value >= 3600 ? `${Math.floor(value / 3600)}:${String(Math.floor(value / 60) % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}` : `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}
export interface StudyVideoMoment { seconds: number; videoId: string; duration: number }
export interface StudyVideoMarker { id: string; label: string; seconds: number; videoId?: string; href: string; kind: 'note' | 'card' }
export function quickVideoNote(text: string, resource: StudyResource, unitId: string, moment: StudyVideoMoment, attach: boolean) {
  if (!attach) return text.trim();
  const label = resource.title.replace(/[\\[\]]/g, '\\$&');
  return `${text.trim()}\n\n[${label} · ${videoTime(moment.seconds)}](<${studyHref(resource.id, unitId, { seconds: moment.seconds })}&video=${encodeURIComponent(moment.videoId)}>)`;
}
