Terminal and Herdr panes are available in LeetAnki Desktop on Linux or macOS with Python 3 installed. They let you run command-line work beside your learning materials. VS Code can remain a separate application for file editing.

## Start a terminal

1. In Study, coding Practice, or Notes, choose **New terminal** in the pane menu.
2. Choose a placement and select **Add pane**.
3. Give the terminal a name and choose its project folder. **Choose…** opens the folder picker.
4. Select **Start terminal**.
5. Click the terminal and type commands as you would in a normal shell.

You can create multiple terminal panes. Each new terminal has its own shell process and environment. A folder is the shell's initial working directory; commands such as `cd` can change it afterward.

## Move or reopen a running shell

Drag, stack, resize, or maximize the pane without restarting its process. Closing its tab hides the terminal but keeps the shell running.

Use **Terminal sessions…** in the workspace toolbar to reopen an existing session. Use the refresh action if the list needs updating. Reopening restores recent output and reconnects to the same running shell.

App-page navigation and reload can reconnect to that shell while the desktop process remains alive. Ordinary shells stop when you exit LeetAnki Desktop. Their saved names and folders can be used for an explicit restart; this does not restore the old running process.

## Stop a shell

Use **Stop terminal** to end that terminal's shell and commands. Closing its pane is not a substitute for stopping it.

**Clear display** clears the visible terminal, not the process. It does not undo commands or delete files.

The app allows up to 16 running shell/Herdr clients at a time. Stop an unused session when you need another process slot.

## Attach to Herdr

Herdr must be installed and available to the desktop app. Choose **Herdr session → Add pane**.

Select an existing named session or enter a name to create one, then choose **Attach / create Herdr session**. Use letters, numbers, hyphens, or underscores in the name. The pane displays Herdr's terminal interface, including its own workspaces and tools.

An existing Herdr session keeps its own workspace state. Attaching to it does not replace its project or automatically launch a coding agent. Maximize the pane when you want more room for Herdr's interface.

## Detach versus stop Herdr

- **Close the pane:** hide this view while its client stays running.
- **Detach Herdr:** end this terminal client and leave the named Herdr session running.
- **Stop Herdr session:** explicitly stop the named session and its commands.

Herdr's independent named session can remain available after LeetAnki exits. Attach to the same name when you return.

## Terminal keyboard controls

**Ctrl+C** goes to the terminal and can interrupt a foreground command. Use **Ctrl/Command+Shift+C** to copy selected terminal text and **Ctrl/Command+Shift+V** to paste.

Terminal programs own their keyboard controls. Escape inside a terminal is available to those programs; use the pane toolbar or double-click the tab to restore a maximized layout.
