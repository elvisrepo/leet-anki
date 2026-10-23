import { localCompletionSource, python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { CompletionContext } from '@codemirror/autocomplete';

type Suggestion = { label: string | { label: string }; sortText?: string };

/** Reuse the Python scope parser to prioritize actual locals over keywords. */
export function prioritizePythonCompletions<T extends Suggestion>(items: T[], code: string, offset: number): (T & { sortText: string })[] {
  const state = EditorState.create({ doc: code, extensions: [python()] });
  const context = new CompletionContext(state, offset, true);
  const locals = new Set(localCompletionSource(context)?.options.map((option) => option.label));
  return items.map((item) => {
    const label = typeof item.label === 'string' ? item.label : item.label.label;
    return { ...item, sortText: `${locals.has(label) ? '0' : '1'}_${item.sortText ?? label}` };
  });
}
