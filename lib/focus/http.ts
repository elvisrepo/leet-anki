/** Next may normalize the URL hostname; the HTTP Host retains the browser-facing address. */
export function sameFocusOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const source = new URL(origin), target = new URL(request.url);
    return source.origin === origin && source.protocol === target.protocol && source.host === (request.headers.get('host') ?? target.host);
  } catch { return false; }
}
