'use client';

import { useRef, useState } from 'react';
import { Button } from './ui';
import { uploadJournalAsset } from '@/app/actions';
import { MAX_DEVICE_RECOVERY_BYTES, createDeviceRecovery, parseDeviceRecovery, restoreDeviceRecovery } from '@/lib/device-recovery';

export function DeviceRecovery() {
  const picker = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ReturnType<typeof parseDeviceRecovery>>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not complete device recovery.'); }
    finally { setBusy(false); }
  };

  return <section className="rounded-xl border border-panel-border bg-panel p-5 sm:p-6" aria-labelledby="device-recovery-title">
    <h3 id="device-recovery-title" className="text-sm font-semibold text-white">Device recovery</h3>
    <p className="mt-1.5 text-xs leading-relaxed text-muted">Save pane layouts, PDF and drawing view positions, and drafts from this browser. Keep this file with your workspace ZIP. When moving to another device, restore the workspace ZIP first.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => void run(async () => {
        const url = URL.createObjectURL(await createDeviceRecovery()), link = document.createElement('a');
        link.href = url; link.download = `leetanki-device-${new Date().toISOString().slice(0,10)}.json`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })}>Download device recovery</Button>
      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => picker.current?.click()}>Choose device recovery file</Button>
      <input ref={picker} type="file" accept="application/json,.json" aria-label="Choose device recovery file" className="hidden" onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        setPreview(undefined);
        void run(async () => {
          if (file.size > MAX_DEVICE_RECOVERY_BYTES) throw new Error('Device recovery file exceeds 64 MB.');
          setPreview(parseDeviceRecovery(await file.text()));
        });
      }} />
    </div>
    {preview && <div className="mt-3 space-y-2 text-xs text-muted">
      <p>{preview.preferences.length} saved views, layouts or quick notes · {preview.notes.length + preview.boards.length} editor drafts · {preview.pdfs.reduce((sum, [, drafts]) => sum + drafts.length, 0)} PDF edits{preview.capture ? ' · 1 Quick capture draft' : ''}</p>
      <p>Restore replaces matching view preferences and keeps existing drafts. Reopen the relevant editor to recover a draft.</p>
      <div className="flex gap-2"><Button type="button" size="sm" disabled={busy} onClick={() => void run(async () => {
        await restoreDeviceRecovery(preview, async file => {
          const form = new FormData(); form.set('file', file);
          const uploaded = await uploadJournalAsset(form);
          if (!uploaded.ok) throw new Error(uploaded.error);
          return uploaded.assetId;
        });
        setPreview(undefined);
        setMessage('Device data restored. Reopen open workspaces to load the saved layouts and draft recovery.');
      })}>Restore device data</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setPreview(undefined)}>Cancel</Button></div>
    </div>}
    {message && <p role="status" className="mt-3 text-xs text-emerald-300">{message}</p>}
    {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
  </section>;
}
