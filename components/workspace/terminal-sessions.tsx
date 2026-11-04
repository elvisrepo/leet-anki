'use client';
import { useState } from 'react';
import { terminalRequest, useDesktopTerminal, type TerminalList } from './terminal-bridge';
/** Hidden panes retain their processes. Reopen their original IDs, including in another workspace. */
export function TerminalSessions({ onOpen }: { onOpen(id: string): void }) {
  const desktop = useDesktopTerminal(), [sessions, setSessions] = useState<TerminalList['sessions']>([]), [error, setError] = useState('');
  if (!desktop) return null;
  const refresh = async () => { try { setSessions((await terminalRequest<TerminalList>({ action: 'list' })).sessions); setError(''); } catch (error) { setError((error as Error).message); } };
  return <><select aria-label="Terminal sessions" value="" onFocus={() => { void refresh(); }} onChange={event => { if (event.target.value) onOpen(event.target.value); }}><option value="">Terminal sessions…</option>{sessions.map(session => <option key={session.id} value={session.id}>{session.name} · {session.kind === 'herdr' ? session.herdrSession : session.id.slice(-4)} · {session.status}</option>)}</select><button type="button" aria-label="Refresh terminal sessions" onClick={() => { void refresh(); }}>↻ Sessions</button>{error && <span role="alert">{error}</span>}</>;
}
