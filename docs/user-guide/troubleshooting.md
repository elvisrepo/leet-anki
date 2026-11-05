Start with the section that matches what you see. Before closing a page after an error, preserve important unsaved work and check whether the editor reports a saved state, a local draft, or a conflict.

## I saved a browser selection but cannot find the note

Check the destination chosen in **Save selection…**. A problem note is attached to the selected problem; it is not automatically an ordinary note named after the browser page.

In Notes, search the problem title and look for **Problem notes**. Clear restrictive type/folder/tag filters. You can also open the problem and inspect its Notes section.

Creating a recall card alone does not create a note. Choosing Both creates the two selected outputs. See [Desktop browser & capture](/docs/desktop-browser).

## Where did Properties, Connections, or the graph go?

They are pane choices in Notes. Select the tool in the pane content menu and choose **Add pane**.

If the workspace is maximized, use **Restore panes**. If the layout has become confusing, **Reset panes** restores the default arrangement without deleting documents.

For a tiny or off-screen graph, use **Fit graph**, expand the graph, or maximize its pane.

## Closing a pane did not delete my note

That is expected. The tab's × closes a view. Use the note's **Properties → Move to Trash** action to trash an ordinary note.

A drawing, material, or notebook opened in another pane is still the same saved content. Closing its view is not a delete action.

## Google Sheets or Docs is read-only

Published previews are read-only. **Edit in browser pane** needs the original edit/share URL and opens it in the app's browser.

Make sure you have saved the original link, signed into the right Google account there, and have permission to edit. **Open in default browser** uses your normal browser and its separate sign-in.

A preview may not update immediately after editing. Refresh the preview and allow time for republishing. See [Study](/docs/study#edit-google-docs-and-sheets).

## A new browser page will not open

Check whether all 32 browser tabs are occupied, and close an unused website tab if needed. Moving or closing the Browser pane does not close those website tabs.

If a website itself cannot load or sign in, use its connection-info/default-browser controls. Website sign-ins in Chrome or Firefox do not automatically transfer to the desktop browser profile.

## A video, PDF, or drawing is too small

Drag the pane divider, move content to another split, or maximize the pane. The video fits the available pane; PDF zoom changes the reader scale. Open an individual drawing block in its own pane when you need a larger canvas.

Use **Restore panes** to return to the previous arrangement.

## My source controls or navigation disappeared

**Focus view** can hide source controls, and **Workspace only** hides more app navigation. Use the source's **Show controls** action or the floating workspace controls to restore them.

A hidden control bar does not mean the source or notebook was removed.

## Saving reports a draft or conflict

A local draft is recovery data on this device. It may not be in the saved document yet. Review the recovery prompt and then save the version you want to keep.

A conflict means another saved version changed while you were editing. Resolve it before attempting to replace or navigate away from the document. Read [Backups, data & recovery](/docs/backups-and-recovery).

## A terminal disappeared, or Herdr is still running

Open **Terminal sessions…** to reconnect to a closed terminal pane. Closing the view keeps its process running while Desktop remains open.

Use **Stop terminal** to end a shell. For Herdr, **Detach Herdr** leaves the named session alive; **Stop Herdr session** ends it. Ordinary shells stop on app exit; Herdr's named sessions are managed separately.

If the terminal options are unavailable, use Desktop. The initial backend requires Python 3 on Linux or macOS, and Herdr must be installed for Herdr panes.

## AI feedback stays queued

Open [Settings → AI insights](/settings#ai-insights). Check the configured connection, worker status, and request allowance. A disconnected worker can leave a request queued; repeatedly clicking Generate does not fix the worker.

Saved feedback remains available even when new requests are limited.

## Does a reload install the latest desktop changes?

A page reload refreshes the web view. Native integrations can require a full desktop restart. When an update asks you to reopen LeetAnki, close and relaunch the application.

For backup or restore questions, read [Backups, data & recovery](/docs/backups-and-recovery). For the basic workflow, return to [Your first session](/docs/getting-started).
