/** Only original Google document links can be opened through this app bridge. */
export function googleEditorReference(value) {
  if (typeof value !== 'string' || value.length > 8192) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || url.port || url.username || url.password) return null;
    const match = /^\/(?:a\/[^/]+\/)?(document|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{3,200})(?:\/(?:edit|view|preview))?\/?$/.exec(url.pathname);
    if (!match) return null;
    const [, product, id] = match;
    const canonical = new URL(`https://docs.google.com/${product}/d/${id}/edit`);
    const gid = url.searchParams.get('gid') ?? new URLSearchParams(url.hash.slice(1)).get('gid');
    if (product === 'spreadsheets' && gid && /^\d{1,20}$/.test(gid)) canonical.hash = `gid=${gid}`;
    return { key: `${product}:${id}`, url: canonical.href };
  } catch { return null; }
}
export function findGoogleEditorTab(tabs, reference) {
  return [...tabs].find(tab => googleEditorReference(tab.url)?.key === reference.key);
}
