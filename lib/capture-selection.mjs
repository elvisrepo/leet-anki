/** @typedef {{ text: string, url: string, title: string }} CaptureSelection */
/** Native context-menu data only; do not read editable fields or the clipboard. */
export function captureSelection(text, url, title, editable = false) {
  if (editable || typeof text !== 'string' || !text.trim() || text.length > 90_000 || typeof url !== 'string' || url.length > 8192) return null;
  try {
    const source = new URL(url);
    if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password) return null;
    return { text: text.trim(), url: source.href, title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 200) : source.hostname };
  } catch { return null; }
}

/** @template {{ title: string, text: string }} T
 * @param {T} draft
 * @param {CaptureSelection} selection
 * @returns {T}
 */
export function appendCaptureSelection(draft, selection) {
  const safe = captureSelection(selection?.text, selection?.url, selection?.title);
  if (!safe) throw new Error('This selection could not be captured. Choose text from an HTTP(S) page.');
  const text = `${draft.text}${draft.text ? '\n\n---\n\n' : ''}${safe.text}\n\nSource: ${safe.title}\n${safe.url}`;
  if (text.length > 100_000) throw new Error('Save this draft before capturing more text (100,000 character limit).');
  return { ...draft, title: draft.title || safe.title, text };
}
