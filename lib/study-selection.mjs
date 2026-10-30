export const MAX_STUDY_SELECTION_TEXT = 100_000;
export const MAX_STUDY_SELECTION_HTML = 1_000_000;
/** @typedef {{ text: string, html?: string }} StudySelection */
/** @returns {StudySelection | undefined} */
export function studySelection(value) {
  if (value == null) return undefined;
  if (typeof value !== 'object' || typeof value.text !== 'string' || value.text.length > MAX_STUDY_SELECTION_TEXT || (value.html !== undefined && (typeof value.html !== 'string' || value.html.length > MAX_STUDY_SELECTION_HTML))) throw new Error('Selection is too large or invalid. Select up to 100,000 text characters.');
  if (!value.text.trim()) return undefined;
  return { text: value.text, ...(value.html?.trim() ? { html: value.html } : {}) };
}
