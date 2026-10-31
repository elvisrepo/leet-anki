import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { notebookAssetIds, remapNotebookAssets } from '../lib/notebook-assets';
import { newTextBlock, newImageBlock } from '../lib/journal';
import { DocumentAutosave } from '../lib/note-autosave';
import { hasPendingRichTextUploads, trackRichTextUpload, waitForRichTextUploads } from '../lib/pending-rich-text-uploads';

describe('rich text media durability', () => {
  it('tracks and remaps Markdown images without changing code examples or remote images', () => {
    const block = newTextBlock('Text ![figure](/api/assets/12)\n\n`![literal](/api/assets/99)` ![remote](https://example.com/x.png)');
    expect([...notebookAssetIds([block, newImageBlock(3)])]).toEqual([12, 3]);
    const remapped = remapNotebookAssets(block, new Map([[12, 42], [99, 100]]));
    expect(remapped.type === 'text' && remapped.text).toContain('![figure](/api/assets/42)');
    expect(remapped.type === 'text' && remapped.text).toContain('`![literal](/api/assets/99)`');
  });
  it('reports failed in-flight uploads so an explicit save can keep the editor open', async () => {
    let fail!: (error: Error) => void;
    const upload = new Promise<void>((_resolve, reject) => { fail = reject; });
    trackRichTextUpload(upload);
    const waiting = waitForRichTextUploads(); fail(new Error('Offline'));
    expect(await waiting).toBe(false); expect(hasPendingRichTextUploads()).toBe(false);
  });
  it('waits for image insertion before saving the latest document', async () => {
    let finish!: () => void;
    const upload = new Promise<void>(resolve => { finish = resolve; });
    trackRichTextUpload(upload);
    const id = crypto.randomUUID();
    const save = vi.fn(async () => ({ ok: true as const }));
    const controller = new DocumentAutosave(`rich:${id}`, id, save, () => {}, () => {});
    const note = { id, title: 'Rich text', tags: [], blocks: [newTextBlock('Before upload')] };
    controller.change(note);
    const request = controller.flush(); await Promise.resolve();
    expect(save).not.toHaveBeenCalled(); expect(hasPendingRichTextUploads()).toBe(true);
    const latest = { ...note, blocks: [newTextBlock('Before ![image](/api/assets/12) after')] };
    controller.change(latest); finish();
    expect((await request).ok).toBe(true); expect(save).toHaveBeenCalledWith(latest);
    await waitForRichTextUploads(); expect(hasPendingRichTextUploads()).toBe(false); controller.stop();
  });
});
