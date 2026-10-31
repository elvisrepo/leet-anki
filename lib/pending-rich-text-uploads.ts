/** Save controllers wait for image insertion before taking their latest document snapshot. */
const pending = new Set<Promise<unknown>>();
const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
export function hasPendingRichTextUploads() { return pending.size > 0; }
export function trackRichTextUpload(request: Promise<unknown>) {
  if (!pending.size && typeof window !== 'undefined') window.addEventListener('beforeunload', warn);
  pending.add(request);
  const finished = () => { pending.delete(request); if (!pending.size && typeof window !== 'undefined') window.removeEventListener('beforeunload', warn); };
  void request.then(finished, finished);
}
export async function waitForRichTextUploads() {
  let ok = true;
  while (pending.size) { const results = await Promise.allSettled([...pending]); if (results.some(result => result.status === 'rejected')) ok = false; }
  return ok;
}
