import { normalizeSelectionCode } from '../lib/selection-code.mjs';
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
        const pre = common?.closest('pre'), editor = common?.closest('.cm-editor,.cm-content,.monaco-editor,[data-code-block],[data-testid="code-block"],.code-block,code[data-language],code[class*="language-"]'), item = common?.closest('li');
        const block = pre || editor || item || common?.closest('h1,h2,h3,h4,h5,h6,blockquote,p,ul,ol,code,strong,em');
        if (block) {
          const wrapper = block.cloneNode(false);
          if (pre && common.closest('code')) { const code = common.closest('code').cloneNode(false); code.append(fragment); wrapper.append(code); }
          else wrapper.append(fragment);
          if (item && !pre) { const list = item.parentElement.cloneNode(false); list.append(wrapper); container.append(list); }
          else container.append(wrapper);
        } else container.append(fragment);
      }
      (${normalizeSelectionCode.toString()})(container);
      // KaTeX exposes the original formula in MathML annotations. Keep it once,
      // rather than copying both the hidden MathML and the visual glyph layout.
      for (const math of container.querySelectorAll('.katex-display,.katex,mjx-container')) {
        if (!container.contains(math)) continue;
        const annotation=math.querySelector('annotation[encoding="application/x-tex"]');
        if (!annotation?.textContent) continue;
        const span=document.createElement('span'); span.setAttribute('data-selection-math',math.classList.contains('katex-display') || math.getAttribute('display') === 'true' ? 'display' : 'inline'); span.textContent=annotation.textContent; math.replaceWith(span);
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
