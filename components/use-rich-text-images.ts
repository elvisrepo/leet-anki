'use client';
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { uploadJournalAsset } from '@/app/actions';
import { MAX_IMAGE_BYTES, IMAGE_MIME_TYPES } from '@/lib/journal';
import { richImageUploads } from '@/lib/rich-text-image-placeholders';
import { trackRichTextUpload } from '@/lib/pending-rich-text-uploads';

export function useRichTextImages(editor: Editor | null, touch: () => void) {
  const [pending, setPending] = useState(0), [error, setError] = useState('');
  const alive = useRef(true), touchRef = useRef(touch);
  useEffect(() => { touchRef.current = touch; }, [touch]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const upload = (files: File[], position?: number) => {
    if (!editor || editor.isDestroyed) return;
    if (files.length > 10) { setError('Add up to 10 images at a time.'); return; }
    if (files.some(file => !IMAGE_MIME_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES)) { setError('Use PNG, JPEG, WebP, GIF or AVIF images, up to 5 MB each.'); return; }
    setError(''); setPending(before => before + files.length);
    const anchors = files.map(file => ({ file, id: crypto.randomUUID() }));
    for (const { id } of anchors) editor.view.dispatch(editor.state.tr.setMeta(richImageUploads, { add: { id, position: position ?? editor.state.selection.from } }).setMeta('addToHistory', false));
    const request = (async () => {
      let failed = false;
      for (const { id, file } of anchors) {
        try {
          const data = new FormData(); data.set('file', file);
          const result = await uploadJournalAsset(data);
          if (!result.ok) throw new Error(result.error);
          if (editor.isDestroyed) continue;
          const at = richImageUploads.getState(editor.state)?.get(id);
          if (at === undefined) throw new Error('The image insertion point was removed. Add the image again at a new position.');
          const inserted = editor.commands.insertContentAt(at, { type: 'image', attrs: { src: `/api/assets/${result.assetId}`, alt: file.name } }, { updateSelection: false });
          if (!inserted) throw new Error('Could not insert the image here. Choose a paragraph and try again.');
        } catch (failure) { failed = true; if (alive.current) setError(failure instanceof Error ? failure.message : 'Could not upload the image. Try again.'); }
        finally {
          if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(richImageUploads, { remove: id }).setMeta('addToHistory', false));
          if (alive.current) setPending(before => before - 1);
        }
      }
      if (failed) throw new Error('An image upload did not complete.');
    })();
    trackRichTextUpload(request); touchRef.current();
  };
  return { pending, error, upload };
}
