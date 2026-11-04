'use client';
import { useEffect, useRef, useState } from 'react';
import { terminalPaneKind } from '@/lib/terminal-panes';
import { terminalRequest, useDesktopTerminal, type TerminalSession, type TerminalSnapshot, type TerminalList, type TerminalEvent } from './terminal-bridge';
import '@xterm/xterm/css/xterm.css';
import type { Terminal } from '@xterm/xterm';

type Props = { id: string };
export function TerminalPane({ id }: Props) {
  const kind = terminalPaneKind(id)!, desktop = useDesktopTerminal(), host = useRef<HTMLDivElement>(null), terminal = useRef<Terminal | null>(null), token = useRef('');
  const [session, setSession] = useState<TerminalSession | null>(null), [capabilities, setCapabilities] = useState<TerminalList | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [cwd, setCwd] = useState(''), [name, setName] = useState(kind === 'herdr' ? 'Herdr' : 'Terminal'), [herdrSession, setHerdrSession] = useState('leetanki'), [herdrSessions, setHerdrSessions] = useState<{ name: string; running: boolean }[]>([]);
  const attach = useRef<(() => Promise<void>) | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    void terminalRequest<TerminalList>({ action: 'list' }).then(list => {
      if (cancelled) return; setCapabilities(list);
      const saved = list.sessions.find(session => session.id === id); setCwd(saved?.cwd || list.defaultCwd);
      if (saved) { setSession(saved); setName(saved.name); setHerdrSession(saved.herdrSession || 'leetanki'); }
    }).catch(error => { if (!cancelled) setError(error.message); });
    if (kind === 'herdr') void terminalRequest<{ name: string; running: boolean }[]>({ action: 'herdr-list' }).then(value => { if (!cancelled) setHerdrSessions(value); }).catch(error => { if (!cancelled) setError(error.message); });
    return () => { cancelled = true; };
  }, [desktop, id, kind]);
  useEffect(() => {
    if (!desktop || !host.current) return;
    let disposed = false, observer: ResizeObserver | null = null, frame = 0, input: { dispose(): void } | null = null, unsubscribe: (() => void) | null = null;
    const viewerToken = crypto.randomUUID(); token.current = viewerToken;
    let receiving = false, queued: TerminalEvent[] = [], sequence = 0, pendingInput = '';
    const sendInput = (data: string) => { for (let index = 0; index < data.length; index += 16384) void terminalRequest({ action: 'write', id, token: viewerToken, data: data.slice(index, index + 16384) }).catch(fail); };
    const fail = (error: unknown) => { if (!disposed) setError(error instanceof Error ? error.message : 'Terminal connection failed.'); };
    void (async () => {
      const [{ Terminal }, { FitAddon }] = await Promise.all([import('@xterm/xterm'), import('@xterm/addon-fit')]);
      if (disposed || !host.current) return;
      const view = new Terminal({ cursorBlink: true, fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 13, scrollback: 5000, allowProposedApi: false, theme: { background: '#0b0d12', foreground: '#e2e8f0', cursor: '#a79bfb', selectionBackground: '#6555bb80' } });
      terminal.current = view; const fit = new FitAddon(); view.loadAddon(fit); view.open(host.current);
      const fitView = () => { if (disposed || !host.current?.checkVisibility() || host.current.clientWidth < 30 || host.current.clientHeight < 30) return; fit.fit(); void terminalRequest({ action: 'resize', id, token: viewerToken, cols: view.cols, rows: view.rows }).catch(fail); };
      observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fitView); }); observer.observe(host.current);
      const receive = (event: TerminalEvent) => {
        if (disposed || event.token !== viewerToken) return;
        if (!receiving) { queued.push(event); return; }
        if (event.type === 'state' && event.session.id === id) setSession(event.session);
        else if (event.type === 'data' && event.id === id && event.seq > sequence) { sequence = event.seq; view.write(event.data, () => { if (!disposed) void terminalRequest({ action: 'ack', id, token: viewerToken, seq: event.seq }).catch(fail); }); }
      };
      unsubscribe = window.workspaceTerminal!.onEvent(receive);
      attach.current = async () => {
        receiving = false;
        const snapshot = await terminalRequest<TerminalSnapshot | null>({ action: 'attach', id, token: viewerToken });
        if (disposed) return;
        view.reset(); sequence = snapshot?.seq ?? 0;
        if (snapshot) { setSession(snapshot); view.write(snapshot.buffer); }
        receiving = true; for (const event of queued) receive(event); queued = [];
        fitView(); if (pendingInput) { const data = pendingInput; pendingInput = ''; sendInput(data); }
      };
      input = view.onData(data => { if (!receiving) { pendingInput = (pendingInput + data).slice(-65536); return; } sendInput(data); });
      // Cmd/Ctrl+Shift+C/V use clipboard without taking Ctrl+C away from the shell.
      view.attachCustomKeyEventHandler(event => {
        if (event.type === 'keydown' && (event.ctrlKey || event.metaKey) && event.shiftKey && ['C', 'V'].includes(event.key.toUpperCase())) {
          event.preventDefault();
          if (event.key.toUpperCase() === 'C') void terminalRequest({ action: 'clipboard-write', id, token: viewerToken, data: view.getSelection() }).catch(fail);
          else void terminalRequest<string>({ action: 'clipboard-read', id, token: viewerToken }).then(text => { if (!disposed) view.paste(text); }).catch(fail);
          return false;
        }
        return true;
      });
      await attach.current();
    })().catch(fail);
    return () => { disposed = true; attach.current = null; cancelAnimationFrame(frame); observer?.disconnect(); input?.dispose(); unsubscribe?.(); terminal.current?.dispose(); terminal.current = null; void terminalRequest({ action: 'detach', id, token: viewerToken }).catch(() => {}); };
  }, [desktop, id]);
  const start = async () => {
    setBusy(true); setError('');
    try { const value = await terminalRequest<TerminalSession>({ action: 'start', id, kind, cwd, name, herdrSession }); setSession(value); await attach.current?.(); terminal.current?.focus(); }
    catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  };
  const stop = async (wholeHerdr = false) => {
    setBusy(true); setError('');
    try { await terminalRequest({ action: wholeHerdr ? 'herdr-stop' : 'stop', id, token: token.current }); if (wholeHerdr) setHerdrSessions(await terminalRequest({ action: 'herdr-list' })); }
    catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  };
  if (!desktop) return <p className="p-4 text-sm text-muted">Open LeetAnki Desktop to use terminal and Herdr panes.</p>;
  const running = session?.status === 'running';
  return <div data-terminal-pane={id} className="flex h-full min-h-0 min-w-0 flex-col bg-[#0b0d12]">
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-panel-border px-3 py-2 text-xs"><span>{session?.name || name} · {running ? 'Running' : session ? `Stopped${session.exitCode !== null ? ` (${session.exitCode})` : ''}` : 'Not started'}</span><span className="flex gap-2"><button type="button" onClick={() => terminal.current?.clear()} className="text-muted">Clear display</button>{running && <button type="button" disabled={busy} onClick={() => { void stop(); }} className="text-rose-300">{kind === 'herdr' ? 'Detach Herdr' : 'Stop terminal'}</button>}{kind === 'herdr' && session && <button type="button" disabled={busy} onClick={() => { void stop(true); }} className="text-rose-300">Stop Herdr session</button>}</span></header>
    {!running && <form onSubmit={event => { event.preventDefault(); void start(); }} className="shrink-0 space-y-2 border-b border-panel-border p-3 text-xs">
      <label className="flex items-center gap-2">Name<input aria-label="Terminal name" className="min-w-0 flex-1 rounded border border-panel-border bg-panel px-2 py-1.5" value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label>
      <label className="flex items-center gap-2">Folder<input aria-label="Terminal folder" className="min-w-0 flex-1 rounded border border-panel-border bg-panel px-2 py-1.5" value={cwd} onChange={event => setCwd(event.target.value)} /><button type="button" className="text-accent" onClick={() => { void terminalRequest<string | null>({ action: 'folder' }).then(value => { if (value) setCwd(value); }).catch(error => setError(error.message)); }}>Choose…</button></label>
      {kind === 'herdr' && <><label className="flex items-center gap-2">Herdr session<input aria-label="Herdr session name" className="min-w-0 flex-1 rounded border border-panel-border bg-panel px-2 py-1.5" value={herdrSession} maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}" onChange={event => setHerdrSession(event.target.value)} /></label><div className="flex gap-2"><select aria-label="Existing Herdr sessions" className="min-w-0 flex-1 rounded border border-panel-border bg-panel p-1.5" value="" onChange={event => { if (event.target.value) setHerdrSession(event.target.value); }}><option value="">Choose an existing Herdr session…</option>{herdrSessions.map(session => <option key={session.name} value={session.name}>{session.name} · {session.running ? 'running' : 'stopped'}</option>)}</select><button type="button" onClick={() => { void terminalRequest<typeof herdrSessions>({ action: 'herdr-list' }).then(setHerdrSessions).catch(error => setError(error.message)); }}>Refresh</button></div></>}
      <button type="submit" disabled={busy || !capabilities?.supported || !capabilities.python || kind === 'herdr' && !capabilities.herdr} className="rounded bg-accent px-3 py-2 text-white disabled:opacity-40">{busy ? 'Starting…' : kind === 'herdr' ? 'Attach / create Herdr session' : session ? 'Restart terminal' : 'Start terminal'}</button>
      <p className="text-[11px] text-muted">{kind === 'herdr' ? 'Named Herdr sessions persist separately. Detach closes this client; Stop Herdr session ends its commands.' : 'Closing this pane hides its shell. Stop terminal ends its commands. Shells stop when LeetAnki exits.'}</p>
      {capabilities && (!capabilities.supported || !capabilities.python) && <p role="alert">Terminal panes require Python 3 on Linux or macOS.</p>}
    </form>}
    {error && <p role="alert" className="shrink-0 px-3 py-2 text-xs text-amber-200">{error}</p>}
    <div ref={host} data-terminal-screen className="min-h-0 min-w-0 flex-1 overflow-hidden p-2" onMouseDown={() => terminal.current?.focus()} />
  </div>;
}
