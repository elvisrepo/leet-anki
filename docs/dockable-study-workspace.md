# Dockable Study workspace

Open a Study material on desktop and choose **Arrange panes** in the workspace header. In Workspace only mode, the Workspace menu has the same option. **Fixed layout** returns to the previous interface.

- Choose content and **Split right**, **Split below**, or **As a tab**, then **Add pane**.
- Drag a pane's tab to an edge to split, or to a tab bar to stack it. Drag separators to resize.
- Open the current source, notebook, recall cards, another material in the topic, or individual notebook blocks. Opening the same content again focuses its existing pane.
- New text, drawing, and code panes create blocks in the current notebook. Existing blocks use their original editor and autosave controller.
- A tab's **Close** button closes its pane. It does not delete its material or block. Block deletion remains in the notebook.
- The notebook pane can be closed while its individual blocks remain open and editable.

The current arrangement is remembered automatically in this browser/Electron profile. **Save layout** stores a named arrangement for the current notebook/material; select it from **Saved layouts** to restore it. **Delete layout** removes a preset, and **Reset panes** restores the source/notebook arrangement. None of these actions deletes study content.

Pane close, reset, restore, and switching layout modes check pending saves first. If a save fails or draft recovery needs attention, the current layout remains open. Video players are paused when their tabs are hidden. Stateful editors and viewers remain mounted to preserve drafts, undo history, and reading position during docking.

This rollout covers Study materials. The Electron browser remains in its native side pane. Practice, standalone Notes, and cross-device layout synchronization are not part of this rollout. Layout preferences are stored locally; content continues to use the existing database and backup system.

Double-click a pane tab to maximize its tab group; double-click it again to restore the surrounding panes and their previous split sizes. The toolbar offers **Maximize pane** and **Restore panes** too. Escape restores panes when focus is outside an editor, graph, or dialog. Maximizing preserves editor instances and works with the existing layout persistence.
