'use client';
import { useMemo, useState, useTransition } from 'react';
import { importRecallText, previewRecallImport, type RecallImportRow } from '@/app/recall/text-actions';
import { renameRecallDeck } from '@/app/recall/actions';
import { MAX_RECALL_TEXT_BYTES, parseRecallText, type RecallColumnMap, type RecallTextOptions } from '@/lib/recall-text';
import { RecallImportFilePicker } from './import-file-picker';
import { RecallPackageTransfer } from './package-transfer';
import { RecallCreateButton } from './create';
import { RecallDeckSelect } from './decks';
import { recallChanged } from './events';
const field = 'min-w-0 rounded-lg border border-panel-border bg-background px-2 py-1.5 text-xs text-slate-200';
const button = 'rounded-lg border border-panel-border px-3 py-2 text-xs text-slate-200 hover:border-accent hover:text-accent disabled:opacity-40';
const columns: RecallColumnMap = { question: 0, answer: 1, deck: -1, tags: -1, id: -1, source: -1 };
const names = { question: 'Front / question', answer: 'Back / answer', deck: 'Deck', tags: 'Tags', id: 'ID / GUID', source: 'Source URL' };
export function RecallTransfer({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [opened, setOpened] = useState(defaultOpen);
  return <details open={defaultOpen || undefined} data-recall-ui className="mt-4 rounded-lg border border-panel-border p-3" onToggle={(e) => { if (e.currentTarget.open) setOpened(true); }}><summary className="cursor-pointer text-xs font-medium text-accent">Decks · Import / export for Anki</summary>{opened && <TransferTools />}</details>;
}
function TransferTools() {
  const [deck, setDeck] = useState(''), [newName, setNewName] = useState('');
  const [text, setText] = useState(''), [fileName, setFileName] = useState('');
  const [options, setOptions] = useState<RecallTextOptions>({ delimiter: 'auto', header: true, html: false, defaultDeck: 'General', duplicates: 'skip', columns });
  const [preview, setPreview] = useState<{ rows: RecallImportRow[]; fingerprint: string } | null>(null);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [pending, start] = useTransition();
  const table = useMemo(() => { if (!text) return null; try { return parseRecallText(text, options.delimiter, options.header); } catch { return null; } }, [text, options.delimiter, options.header]);
  const patch = (next: Partial<RecallTextOptions>) => { setOptions({ ...options, ...next }); setPreview(null); setMessage(''); };
  const perform = (work: () => Promise<void>) => start(async () => { setError(''); setMessage(''); try { await work(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not complete the operation.'); } });
  const download = (format: 'csv' | 'tsv') => perform(async () => {
    const query = new URLSearchParams({ format }); if (deck) query.set('deck', deck);
    const response = await fetch(`/api/recall/export?${query}`); if (!response.ok) throw new Error((await response.json()).error || 'Could not export.');
    const url = URL.createObjectURL(await response.blob()), anchor = document.createElement('a'); anchor.href = url; anchor.download = `recall-cards.${format}`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage('Exported card content. Review schedules remain independent. In Anki, map Front and Back; ID and Source may be ignored.');
  });
  return <div className="mt-4 min-w-0 space-y-5"><RecallPackageTransfer /><h2 className="text-sm font-semibold text-white">Text files · CSV / TSV</h2>
    <div className="flex flex-wrap gap-2"><RecallCreateButton source={{}} label="Add card" /><RecallDeckSelect value={deck} onChange={setDeck} disabled={pending} /><button className={button} disabled={pending} onClick={() => download('tsv')}>Export TSV</button><button className={button} disabled={pending} onClick={() => download('csv')}>Export CSV</button></div>
    <p className="text-xs text-muted">Exports support Anki Basic front/back cards, decks and tags. Source links are included in the answer and a separate column. Formatting, math and image URLs are retained; image files and scheduling are not bundled. Cloze cards export as separate Basic questions with blanks.</p>
    {deck && <div className="flex flex-wrap items-center gap-2"><input aria-label="New deck name" maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New name or existing deck" className={field} /><button disabled={pending || !newName.trim()} className={button} onClick={() => { if (!confirm(`Move all cards from “${deck}” to “${newName.trim()}”? Existing decks will be merged. Schedules and sources will be retained.`)) return; perform(async () => { const result = await renameRecallDeck(deck, newName); if (!result.ok) throw new Error(result.error); setDeck(newName.trim()); setNewName(''); recallChanged(); setMessage('Deck moved; schedules retained.'); }); }}>Rename / move deck</button></div>}
    <section className="space-y-3 border-t border-panel-border pt-4"><h3 className="text-sm font-semibold text-white">Import CSV / TSV</h3>
      <RecallImportFilePicker label="Import recall text file" disabled={pending} accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" extensions={['.csv', '.tsv', '.txt']} hint="CSV, TSV or TXT · up to 2 MB · preview before importing" onSelect={(file) => { setPreview(null); setText(''); setFileName('');
        perform(async () => { if (file.size > MAX_RECALL_TEXT_BYTES) throw new Error('Choose a UTF-8 file smaller than 2 MB.'); const value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); const parsed = parseRecallText(value); setText(value); setFileName(file.name); setOptions({ delimiter: 'auto', header: parsed.header, html: parsed.html, defaultDeck: parsed.defaultDeck, duplicates: 'skip', columns: parsed.columns }); setPreview(null); });
      }} />
      {text && <><p className="text-xs text-muted">{fileName} · {table?.rows.length ?? '?'} rows · up to 1,000 per import</p>
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted"><label>Separator <select aria-label="Import separator" value={options.delimiter} onChange={(e) => patch({ delimiter: e.target.value as RecallTextOptions['delimiter'] })} className={field}><option value="auto">Auto</option><option value=",">Comma</option><option value={'\t'}>Tab</option><option value=";">Semicolon</option></select></label><label><input type="checkbox" checked={options.header} onChange={(e) => patch({ header: e.target.checked })} /> First data row is a header</label><label><input type="checkbox" checked={options.html} onChange={(e) => patch({ html: e.target.checked })} /> Import HTML formatting and image links</label></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(Object.keys(columns) as (keyof RecallColumnMap)[]).map((key) => <label key={key} className="space-y-1 text-xs text-muted">{names[key]}<select aria-label={`Map ${names[key]}`} value={options.columns[key]} onChange={(e) => patch({ columns: { ...options.columns, [key]: Number(e.target.value) } })} className={`${field} block w-full`}>{!['question', 'answer'].includes(key) && <option value={-1}>None</option>}{table?.headers.map((name, i) => <option key={i} value={i}>{i + 1}: {name || 'Unnamed'}</option>)}</select></label>)}</div>
        <div className="flex flex-wrap gap-3"><label className="text-xs text-muted">Default deck <input aria-label="Import default deck" value={options.defaultDeck} maxLength={120} onChange={(e) => patch({ defaultDeck: e.target.value })} className={field} /></label><label className="text-xs text-muted">Existing cards <select aria-label="Import duplicates" value={options.duplicates} onChange={(e) => patch({ duplicates: e.target.value as 'skip' | 'update' })} className={field}><option value="skip">Skip duplicates</option><option value="update">Update content, keep scheduling</option></select></label></div>
        <button disabled={pending} className={button} onClick={() => perform(async () => { const result = await previewRecallImport(text, options); if (!result.ok) throw new Error(result.error); setPreview(result); })}>Preview import</button>
      </>}
      {preview && <div className="space-y-3"><p className="text-xs text-muted">{preview.rows.filter((r) => r.status === 'new').length} new · {preview.rows.filter((r) => r.status === 'update').length} updates · {preview.rows.filter((r) => r.status === 'skip').length} skipped · {preview.rows.filter((r) => r.status === 'invalid').length} invalid</p>
        <div className="max-h-72 overflow-auto rounded-lg border border-panel-border"><table className="w-full text-left text-xs"><thead><tr><th className="p-2">Row / action</th><th className="p-2">Front</th><th className="p-2">Back</th><th className="p-2">Deck / tags</th></tr></thead><tbody>{preview.rows.slice(0, 100).map((row) => <tr key={`${row.row}:${row.presentation.cloze}`} className="border-t border-panel-border align-top"><td className="p-2">{row.row} · {row.status}<p className="max-w-48 text-muted">{row.message}</p></td><td className="max-w-64 whitespace-pre-wrap break-words p-2">{row.question.slice(0, 400)}</td><td className="max-w-64 whitespace-pre-wrap break-words p-2">{row.answer.slice(0, 400)}</td><td className="max-w-48 break-words p-2">{row.deck}<p>{row.tags.join(', ')}</p></td></tr>)}</tbody></table></div>
        {preview.rows.length > 100 && <p className="text-xs text-muted">Showing the first 100 preview rows. All {preview.rows.length} rows were validated.</p>}
        <button disabled={pending || !preview.rows.some((r) => ['new', 'update'].includes(r.status))} className={`${button} bg-accent/15 text-accent`} onClick={() => perform(async () => { const result = await importRecallText(text, options, preview.fingerprint); if (!result.ok) throw new Error(result.error); setPreview(null); recallChanged(); setMessage(`Imported ${result.added} new cards, updated ${result.updated}, skipped ${result.skipped} duplicates and ${result.invalid} invalid rows.`); })}>Import valid rows</button>
      </div>}
      <p className="text-[11px] text-muted">Basic and cloze text cards supported. Image URLs are retained; upload files locally to keep your own copy. Audio/video attachments are flagged. Existing source links and schedules are kept when updating a card.</p>
    </section>
    {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}{message && <p role="status" className="text-sm text-emerald-300">{message}</p>}
  </div>;
}
