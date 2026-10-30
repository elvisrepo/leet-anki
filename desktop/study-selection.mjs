import { studySelection } from '../lib/study-selection.mjs';

/** Read only the current DOM selection, before moving focus to the app. */
export async function selectedStudyContent(contents, context = {}) {
  if (context.editable) return undefined;
  const frame = context.frame || contents.focusedFrame || contents.mainFrame;
  let result;
  try {
    result = await frame.executeJavaScript(`(() => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode?.parentElement;
      if (document.activeElement?.matches('input,textarea') || document.activeElement?.isContentEditable || anchor?.isContentEditable || anchor?.closest('input,textarea')) return { editable: true };
      if (!selection || selection.isCollapsed) return null;
      const text = selection.toString(); if (text.length > 100000) return { error: 'Select up to 100,000 text characters.' };
      const container = document.createElement('div');
      for (let index = 0; index < selection.rangeCount; index++) {
        const range = selection.getRangeAt(index), fragment = range.cloneContents();
        const common = range.commonAncestorContainer.nodeType === 1 ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement;
        const pre = common?.closest('pre'), item = common?.closest('li');
        const block = pre || item || common?.closest('h1,h2,h3,h4,h5,h6,blockquote,p,ul,ol,code,strong,em');
        if (block) {
          const wrapper = block.cloneNode(false);
          if (pre && common.closest('code')) { const code = common.closest('code').cloneNode(false); code.append(fragment); wrapper.append(code); }
          else wrapper.append(fragment);
          if (item && !pre) { const list = item.parentElement.cloneNode(false); list.append(wrapper); container.append(list); }
          else container.append(wrapper);
        } else container.append(fragment);
      }
      const html = container.innerHTML; if (html.length > 1000000) return { error: 'Selected formatting is too large. Select a smaller passage.' };
      return { text, html };
    })()`);
  } catch { /* Native context text remains a fallback for unavailable frames. */ }
  if (result?.editable) return undefined;
  if (result?.error) throw new Error(result.error);
  if (result?.text?.trim()) return studySelection(result);
  return context.text?.trim() ? studySelection({ text: context.text }) : undefined;
}
