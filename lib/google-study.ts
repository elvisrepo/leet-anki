export type GoogleStudyKind = 'google_docs' | 'google_sheets';
export function isGoogleStudyKind(kind: string): kind is GoogleStudyKind { return kind === 'google_docs' || kind === 'google_sheets'; }

/** Only Google's actual published URLs can become iframes. Never derive a
 * publication ID or turn a private edit link into a published document. */
export function googleStudySource(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password) return null;
    const match = /^\/(?:a\/[^/]+\/)?(document|spreadsheets)\/(?:u\/\d+\/)?d\/(e\/)?([\w-]{3,200})(?:\/(edit|view|preview|pub|pubhtml))?\/?$/.exec(url.pathname);
    if (!match) return null;
    const [, product, publishedId, id, action] = match;
    const kind: GoogleStudyKind = product === 'document' ? 'google_docs' : 'google_sheets';
    const published = kind === 'google_docs' ? action === 'pub' : action === 'pubhtml';
    if ((publishedId && !published) || (action === 'pub' && kind !== 'google_docs') || (action === 'pubhtml' && kind !== 'google_sheets')) return null;
    const canonical = new URL(`https://docs.google.com/${product}/d/${publishedId ?? ''}${id}/${published ? action : 'edit'}`);
    const gid = url.searchParams.get('gid') ?? new URLSearchParams(url.hash.slice(1)).get('gid');
    if (kind === 'google_sheets' && gid && /^\d{1,20}$/.test(gid)) {
      if (published) { canonical.searchParams.set('gid', gid); canonical.searchParams.set('single', 'true'); }
      else canonical.hash = `gid=${gid}`;
    }
    const openUrl = canonical.href;
    if (published && kind === 'google_docs') canonical.searchParams.set('embedded', 'true');
    if (published && kind === 'google_sheets') { canonical.searchParams.set('widget', 'true'); canonical.searchParams.set('headers', 'false'); }
    return { kind, published, openUrl, embedUrl: published ? canonical.href : null };
  } catch { return null; }
}
