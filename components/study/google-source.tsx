'use client';
import { useState } from 'react';
import { googleStudySource, type GoogleStudyKind } from '@/lib/google-study';
import { useDesktopBrowser } from '../workspace/browser-pane';

export function StudyGoogleSource({ kind, url, originalUrl, title }: { kind: GoogleStudyKind; url: string; originalUrl: string | null; title: string }) {
  const desktop = useDesktopBrowser();
  const nativeEditor = desktop && !!window.workspaceBrowser?.openGoogleEditor;
  const [opening, setOpening] = useState(false);
  const [revision, setRevision] = useState(0);
  const [windowError, setWindowError] = useState('');
  const source = googleStudySource(url);
  const original = originalUrl ? googleStudySource(originalUrl) : null;
  const label = kind === 'google_docs' ? 'Google Docs' : 'Google Sheets';
  const openUrl = source && !source.published ? source.openUrl : original && !original.published ? original.openUrl : source?.openUrl;
  const editorUrl = source && !source.published ? source.openUrl : original && !original.published ? original.openUrl : null;
  const openInBrowser = async () => {
    if (!editorUrl || !window.workspaceBrowser?.openGoogleEditor) return;
    setWindowError(''); setOpening(true);
    try { const result = await window.workspaceBrowser.openGoogleEditor(editorUrl); if (!result.ok) throw new Error(result.error || 'Could not open the Google editor.'); }
    catch (error) { setWindowError(error instanceof Error ? error.message : 'Could not open the Google editor. Restart LeetAnki to reconnect.'); }
    finally { setOpening(false); }
  };
  const openDefaultBrowser = async () => {
    if (!editorUrl || !window.workspaceBrowser?.openGoogleExternal) return;
    setWindowError('');
    try { const result = await window.workspaceBrowser.openGoogleExternal(editorUrl); if (!result.ok) throw new Error(result.error || 'Could not open your default browser.'); }
    catch (error) { setWindowError(error instanceof Error ? error.message : 'Could not open your default browser.'); }
  };
  const openEditor = () => {
    if (!editorUrl) return;
    setWindowError('');
    const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
    const width = Math.min(screen.availWidth, Math.max(640, Math.floor(screen.availWidth / 2)));
    const height = Math.min(screen.availHeight, Math.max(400, screen.availHeight - 64));
    const left = (screen.availLeft ?? 0) + screen.availWidth - width;
    const top = screen.availTop ?? 0;
    // Open synchronously from the click so popup blockers can recognize it.
    // Detach the opener before navigating to a different origin.
    const editor = window.open('about:blank', '_blank', `popup=yes,width=${width},height=${height},left=${left},top=${top}`);
    if (!editor) { setWindowError('The browser blocked the editor window. Allow popups for this app, or use the Open in Google link.'); return; }
    editor.opener = null;
    editor.location.replace(editorUrl);
    editor.focus();
  };
  return <div className="flex h-full min-h-0 flex-col">
    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-panel-border p-3">
      <div><h3 className="text-sm font-medium">{label}</h3><p className="mt-1 text-[11px] text-muted">{source?.published ? 'Published preview · read only' : 'Private document link · preview not configured'}</p></div>
      <div className="flex flex-wrap items-center gap-3">{source?.embedUrl && <button type="button" onClick={() => setRevision((value) => value + 1)} className="text-xs text-muted hover:text-white">Refresh preview</button>}{editorUrl && <button type="button" onClick={nativeEditor ? () => { void openInBrowser(); } : openEditor} disabled={opening} className="rounded-lg bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{opening ? 'Opening…' : nativeEditor ? 'Edit in browser pane' : 'Open editor window ↗'}</button>}{nativeEditor && editorUrl && window.workspaceBrowser?.openGoogleExternal ? <button type="button" onClick={() => { void openDefaultBrowser(); }} className="rounded-lg bg-accent/15 px-3 py-2 text-xs text-accent">Open in default browser ↗</button> : openUrl && <a href={openUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-accent/15 px-3 py-2 text-xs text-accent">{editorUrl ? `Open in ${label} ↗` : 'Open published preview ↗'}</a>}</div>
    </header>
    {windowError && <p role="alert" className="border-b border-panel-border px-3 py-2 text-xs text-amber-200">{windowError}</p>}
    {!editorUrl && <p className="border-b border-panel-border px-3 py-2 text-xs text-muted">Only a published preview link is saved. Add the original edit/share link when adding this material to enable editing.</p>}
    {source?.embedUrl && source.kind === kind ? <>
      <iframe key={revision} src={source.embedUrl} title={`${title} — ${label} published preview`} className="min-h-96 w-full flex-1 border-0 bg-white" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" />
      <p className="border-t border-panel-border px-3 py-2 text-[11px] leading-relaxed text-muted">{nativeEditor ? 'Edit in browser pane opens the original document beside your notes. Sign into Google there with an account that can edit this document.' : 'Open editor window requests a separate window on the right side of your screen; your browser controls its final placement.'} Refresh the preview after editing. Google may take a few minutes to republish changes.</p>
    </> : <div className="space-y-4 overflow-y-auto p-5 text-sm leading-relaxed">
      <h4 className="font-semibold text-white">Keep your document beside your notes</h4>
      <p className="text-muted">{nativeEditor ? 'Edit this document in the Browser pane beside your notes. Sign into Google there with an account that has editing permission.' : 'Google supports published previews inside other apps. Its full editor opens in a separate tab. Your notes stay in this workspace.'}</p>
      <ol className="list-decimal space-y-2 pl-5 text-muted"><li>{nativeEditor ? 'Choose Edit in browser pane above.' : <>Open the document in {label}.</>}</li><li>If you want a preview here, choose <span className="text-slate-200">File → Share → Publish to web</span> and copy its published link.</li><li>Use this section’s edit button in the contents header to save that link as its source URL.</li></ol>
      <p className="rounded-lg border border-panel-border p-3 text-xs text-muted">Publishing changes who can view the document. Keep sensitive documents private and use Open in {label} instead. This app never publishes files or changes sharing permissions.</p>
      <a href="https://support.google.com/docs/answer/183965" target="_blank" rel="noopener noreferrer" className="text-xs text-accent underline">Google’s publishing and embedding instructions ↗</a>
    </div>}
  </div>;
}
