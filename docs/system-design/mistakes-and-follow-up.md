# Mistakes and follow-up practice

Learning points connect an attempt to a specific correction and a concrete practice
prompt. They live inside the existing problem, attempt, AI-feedback, and Review
screens. There is no new main-navigation tab.

## Workflow

- After logging an attempt, use **Capture a mistake**. Historical attempts have a
  **Capture mistake** action, and each problem has a **Mistakes & follow-up** panel.
- Choose a category, describe the mistake, and write a follow-up task. Optionally
  link an existing note and another practice problem.
- Saved AI findings have **Save as mistake**. This opens an editable form; nothing
  is stored until the learner accepts it. It reuses saved feedback and makes no
  provider request or quota charge.
- Review shows a problem's open learning points, including points targeting that
  problem as follow-up practice. Its collapsible **Mistakes & follow-up practice**
  section also exposes the broader queue, even when no problem reviews are due.
- Entries can be edited, resolved, reopened, or removed. Resolution is explicit;
  logging a successful attempt does not automatically resolve a learning point.
  Problem scheduling and mastery calculations remain independent.

## Storage and validation

Migration `0031_learning_mistakes` creates `learning_mistakes`. Each UUID-keyed row
stores its origin problem, optional attempt, category, description, follow-up,
optional note and practice problem, manual/accepted-AI source, creation time, and
optional resolution time. Foreign keys preserve referential integrity. Deleting
an attempt or note clears that link while retaining the learning point. Deleting
the origin problem removes its learning points.

`lib/mistakes.ts` defines shared validation and limits. `app/mistakes/actions.ts`
validates that an attempt belongs to the original problem, that linked notes are
available, and that practice problems exist. Retrying a save uses the same UUID.
`lib/mistake-storage.ts` supplies scoped queries, ordering open entries first.
The UI displays at most 500 entries per scope and indicates that limit when hit.

## Export and restore

Portable JSON/ZIP backups include the optional `mistakes` collection and preview
its size. Origin/practice problems use slugs; attempt references use positions in
the exported attempt array. Restore remaps them to new attempt IDs inside the
same transaction, after notes have been restored. Validation rejects duplicate
UUIDs, invalid attempt references, and cross-problem references. A missing note
or unavailable practice problem clears the optional link on restore. Unknown
origin problems are skipped. Older backups without `mistakes` leave existing
learning points in place, with foreign-key links cleared if their targets are
replaced. Database backups include the new table automatically.

## Verification

Unit checks cover capture validation and portable-backup references. The isolated
PostgreSQL test covers linked notes/problems, attempt ownership, idempotent saves,
editing, resolution/reopening, backup ID remapping, and foreign-key deletion
behavior. It runs through `npm run test:knowledge-db -- tests/mistakes-db.test.ts`.
