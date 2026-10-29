export const MISSING_DOCUMENT_LABEL = 'Linked document deleted or unavailable. Restore it from Trash or edit the link.';

/** Identify document routes, excluding collection pages and navigation such as Trash. */
export function linkedDocumentId(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//')) return null;
  try {
    const url = new URL(href, 'http://documents.local');
    const note = /^\/notes\/([^/]+)\/?$/.exec(url.pathname);
    if (note && note[1] !== 'trash') return `note:${decodeURIComponent(note[1])}`;
    const journal = /^\/journal\/(\d+)\/?$/.exec(url.pathname);
    return journal ? `journal:${Number(journal[1])}` : null;
  } catch { return null; }
}

/** An initially loading index cannot establish that a document is missing. */
export function isMissingDocumentLink(href: string, availableIds: ReadonlySet<string>, ready: boolean): boolean {
  const id = linkedDocumentId(href);
  return ready && id !== null && !availableIds.has(id);
}
