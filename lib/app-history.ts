const KEY = '__leetankiHistory';
type Entry = { session: string; index: number };
type HistoryPort = Pick<History, 'state' | 'pushState' | 'replaceState' | 'back' | 'forward'>;
const entry = (state: unknown): Entry | null => {
  const value = state && typeof state === 'object' ? (state as Record<string, unknown>)[KEY] as Entry | undefined : undefined;
  return value && typeof value.session === 'string' && Number.isSafeInteger(value.index) && value.index >= 0 ? value : null;
};

/** Track only entries visited inside this app, preserving all Next.js history state. */
export function createAppHistory(history: HistoryPort, storage: Pick<Storage, 'getItem' | 'setItem'>, sessionId: string, changed: () => void) {
  let current = entry(history.state) ?? { session: sessionId, index: 0 };
  let maximum = current.index;
  try { const saved = Number(storage.getItem(`${KEY}:${current.session}`)); if (Number.isSafeInteger(saved)) maximum = Math.max(maximum, saved); } catch { /* Navigation still works without storage. */ }
  const push = history.pushState.bind(history), replace = history.replaceState.bind(history);
  const stateWithEntry = (state: unknown, next: Entry) => ({ ...(state && typeof state === 'object' ? state : {}), [KEY]: next });
  const publish = () => { try { storage.setItem(`${KEY}:${current.session}`, String(maximum)); } catch { /* Private browsing can disable storage. */ } changed(); };
  replace(stateWithEntry(history.state, current), '');
  history.pushState = (state, unused, url) => {
    const next = { session: current.session, index: current.index + 1 };
    push(stateWithEntry(state, next), unused, url);
    current = next; maximum = next.index; publish();
  };
  history.replaceState = (state, unused, url) => { replace(stateWithEntry(state, current), unused, url); publish(); };
  return {
    snapshot: () => `${current.index > 0 ? 1 : 0}:${current.index < maximum ? 1 : 0}`,
    back: () => { if (current.index > 0) history.back(); },
    forward: () => { if (current.index < maximum) history.forward(); },
    pop: () => {
      const next = entry(history.state);
      if (next?.session === current.session) current = next;
      else { current = next ?? { session: sessionId, index: 0 }; maximum = current.index; }
      publish();
    },
  };
}
