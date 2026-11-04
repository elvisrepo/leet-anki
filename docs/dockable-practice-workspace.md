# Dockable Practice workspace

Open a coding problem's Solve workspace and choose **Arrange panes**. The initial arrangement has problem information, drawing board, and Python code. **Fixed layout** returns to the original view.

Choose **Problem notes** or **My solution** to work on those documents beside the problem. These use the same saved notes and solution as the problem detail page. The problem pane retains its description, framework, techniques, and cheatsheets; its Solution tab opens the separate solution pane when arranging panes.

Choose **Split right**, **Split below**, or **As a tab**, then **Add pane**. Drag tabs to another tab bar or an edge, and drag separators to resize. Adding content already open focuses its existing pane.

Closing a pane keeps its editor alive and preserves content, undo history, and debugger state. Add the pane again to reopen it. Closing panes, resetting, restoring, and switching modes flush pending saves first; a failed save keeps the current panes open. Problem notes also retain their explicit **Save notes** button.

The current arrangement is restored automatically for that problem on this device. Enter a layout name and choose **Save layout** to keep a named arrangement; use **Saved layouts** to restore it. **Delete layout** removes a preset. **Reset panes** returns to the three default panes without deleting content.

The timer, recorder, attempt logging, and snapshot history continue to use the same live code and drawing editors, including when their panes are closed. The native Electron browser remains separate. Layout preferences are local to this browser/Electron profile; saved code, notes, solution blocks, and drawing scenes continue to use the database and existing backups.

Double-click a pane tab to maximize its tab group; double-click it again to restore the surrounding panes and their previous split sizes. The toolbar offers **Maximize pane** and **Restore panes** too. Escape restores panes when focus is outside an editor, graph, or dialog. Maximizing preserves editor instances and works with the existing layout persistence.
