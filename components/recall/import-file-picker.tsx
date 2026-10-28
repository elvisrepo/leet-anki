'use client';
import { useId, useRef, useState } from 'react';

export function RecallImportFilePicker({ accept, extensions, label, hint, disabled, onSelect }: {
  accept: string; extensions: string[]; label: string; hint: string; disabled: boolean; onSelect: (file: File) => void;
}) {
  const input = useRef<HTMLInputElement>(null), dragDepth = useRef(0), description = useId();
  const [dragging, setDragging] = useState(false), [fileName, setFileName] = useState(''), [error, setError] = useState('');
  const choose = (file: File) => {
    if (disabled) return;
    if (!extensions.some((extension) => file.name.toLowerCase().endsWith(extension))) { setError(`Choose a ${extensions.join(' or ')} file.`); return; }
    setError(''); setFileName(file.name); onSelect(file);
  };
  return <div className="min-w-0 space-y-2">
    <input ref={input} aria-label={label} disabled={disabled} type="file" accept={accept} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) choose(file); }} />
    <button type="button" disabled={disabled} aria-label={`Choose ${extensions.join(' / ')} file`} aria-describedby={description}
      onClick={() => input.current?.click()}
      onDragEnter={(event) => { event.preventDefault(); if (!disabled && event.dataTransfer.types.includes('Files')) { dragDepth.current++; setDragging(true); } }}
      onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = disabled ? 'none' : 'copy'; }}
      onDragLeave={(event) => { event.preventDefault(); dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); dragDepth.current = 0; setDragging(false); if (disabled) return; const files = event.dataTransfer.files; if (files.length > 1) { setError('Choose one file at a time.'); return; } if (files[0]) choose(files[0]); }}
      className={`flex w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-5 py-6 text-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-panel disabled:cursor-wait disabled:opacity-50 sm:flex-row sm:justify-start sm:text-left ${dragging ? 'border-accent bg-accent/15' : 'border-accent/35 bg-accent/5 hover:border-accent hover:bg-accent/10'}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /></svg></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-200">{dragging ? 'Drop your file here' : 'Drag a file here to import'}</span><span id={description} className="mt-1 block text-xs text-muted">{hint}</span></span>
      <span className="shrink-0 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-sm">{disabled ? 'Please wait…' : fileName ? 'Choose another file' : 'Choose file'}</span>
    </button>
    {fileName && <p role="status" title={fileName} className="truncate text-xs text-slate-300"><span className="text-muted">Selected file:</span> {fileName}</p>}
    {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
  </div>;
}
