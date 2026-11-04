'use client';
import { useEffect, useRef, type ComponentProps } from 'react';
import { NotesForm, type NotesFormHandle } from '../notes-form';
import { useWorkspaceDock } from '../workspace/dock-context';
/** Problem notes share their existing record and participate in layout save guards. */
export function NotesProblemNoteForm(props: ComponentProps<typeof NotesForm>) {
  const handle = useRef<NotesFormHandle>(null), { registerGuard } = useWorkspaceDock();
  useEffect(() => { registerGuard('problem-notes', async () => await handle.current?.flush() !== false); return () => registerGuard('problem-notes', null); }, [registerGuard]);
  return <NotesForm {...props} saveRef={handle} />;
}
