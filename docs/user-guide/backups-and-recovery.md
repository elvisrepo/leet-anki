Saved learning content, local drafts, desktop preferences, and live sessions have different lifetimes. Understanding the difference makes recovery much easier.

## What is saved where

| Kind of work | What to expect |
| --- | --- |
| Saved notes, problem notes, attempts, Study records, cards, and reviews | Saved application data. |
| Uploaded PDFs, image attachments, and saved recordings | Files or assets referenced by the application. |
| Unsaved editor/capture drafts | Device/profile-local recovery data; not a substitute for a saved document. |
| Pane layouts and other browser-local preferences | Associated with this browser/device profile. |
| Browser website sign-ins | Stored in LeetAnki Desktop's separate browser profile. |
| Running terminal shells | Live desktop processes; they stop when the app exits. |
| Named Herdr sessions | Managed separately by Herdr. |

Changing browsers or using another device does not automatically transfer local drafts, layouts, website sign-ins, or running sessions.

## Make a workspace backup

Open [Settings → Backups & data](/settings#backups).

1. Save important edits and finish saving recordings.
2. Use **Check contents & size** to inspect the saved-work inventory.
3. Download the **Workspace backup** ZIP.
4. Keep the file somewhere you can recover it if this machine or profile is lost.

The workspace backup includes supported application data and assets such as original uploaded PDFs, image attachments, saved replay/audio files, saved working code, and supported desktop layout information when available.

It is a logical application backup. It is not an installation bundle, a copy of every file on the computer, or a backup of live terminal/Herdr processes. Browser cookies/sign-ins, API connection secrets, unsaved local drafts, and installed dependencies are not included.

A JSON export, a deck export, a database snapshot, and a workspace ZIP serve different purposes. Prefer the workspace ZIP when you want supported application data together with its media files.

## Restore carefully

Selecting a backup opens a preview. Review its date, contents, media inventory, warnings, and optional desktop-layout choice before confirming.

**Replace data & import** replaces supported current application data. Make a backup of the current workspace first if you may want to return to it.

Older formats may not include newer media or working-code/layout collections. Read the import preview rather than assuming every format preserves the same things. Imported problem data also depends on the destination app having the relevant problem catalog.

After a restore, review the result and any warnings. A desktop-layout restore can require restarting the app.

## Recover a draft or resolve a conflict

If an editor reports an unsaved local draft, choose recovery only after reviewing which version it represents. A restored draft still needs to be saved.

A conflict means the saved document changed while another editor or version was working on it. Resolve the conflict instead of repeatedly navigating away or overwriting without checking.

If saving or exporting fails, keep the current work available, read the error, and check connection/storage status. Copy or export important unsaved text before closing the page when needed.

## Protect drawing images and source material

Images stored as supported notebook/drawing assets belong with the saved document and its backup. A link to an external website or image still depends on that external resource remaining available.

Keep a workspace backup when a diagram or attachment matters. Do not treat a browser tab or an external source link as a permanent copy of its contents.
