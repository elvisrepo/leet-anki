# Terminal and Herdr panes

In LeetAnki Desktop, Study, Practice and Notes offer **New terminal** and **Herdr session** in the pane content menu. Choose a folder and start the shell, or enter a Herdr session name and attach/create it. Every new pane gets a distinct saved ID; multiple shells can run beside notes, materials and coding panes.

Move, resize, stack or maximize terminal tabs like other panes. Closing a tab detaches its viewer and keeps its process running. Use **Terminal sessions…** (or **Refresh sessions**) to reopen it, including from another workspace. App reload/navigation reattaches the same process and replays a bounded output buffer. **Stop terminal** explicitly ends that PTY and its jobs. Normal shells stop when the desktop app exits; stopped session names and folders remain available for an explicit restart.

Herdr uses `herdr --session NAME` and its installed `session list --json` / `session stop NAME --json` commands. The Herdr pane lists existing named sessions. **Detach Herdr** stops only the PTY client; Herdr's independent session server continues and can be reattached after app restart. **Stop Herdr session** ends the named server and its jobs. LeetAnki never automatically launches an agent, deletes sessions, or changes the user's Herdr configuration.

Ctrl+C belongs to the shell. Ctrl/Cmd+Shift+C copies selected terminal text; Ctrl/Cmd+Shift+V pastes through xterm's bracketed-paste support. Escape remains available to terminal applications even when the pane is maximized.

## Implementation

- The display uses `@xterm/xterm` and `@xterm/addon-fit` with local bundled assets.
- Electron owns session processes, metadata, folder selection and clipboard operations. Its sandboxed app preload exposes a terminal-specific IPC bridge; no terminal HTTP endpoint exists. The main process checks the exact local app WebContents, main frame and origin. Remote browser views, login popups and iframes get no terminal bridge.
- Viewer tokens prevent stale/unmounted terminal instances from writing, resizing, stopping or acknowledging another viewer's stream. Renderer output is terminal text, never injected HTML.
- `desktop/terminal-pty.py` uses Python's POSIX PTY support for interactive shells and TUI applications. JSON messages carry input and resize operations. UTF-8 is decoded incrementally. Output acknowledgements apply backpressure; detached terminals keep only the most recent 512K characters of terminal text in memory.
- Closing/navigation detaches viewers. Stopping a PTY terminates its session's process groups, including foreground/background jobs. Desktop shutdown stops its PTYs; worker stdin EOF also cleans them up if the parent exits unexpectedly.
- Metadata in the dedicated desktop profile's `terminal-sessions.json` contains pane IDs, names, folders and Herdr names. Terminal output is not persisted there. Restoring layouts/metadata never starts a command automatically.
- The initial backend requires Python 3 on Linux or macOS. Windows panes explain the missing backend. A maximum of 16 shells/Herdr clients may run simultaneously; closing a pane frees layout space, and stopping a session frees a process slot.

## Verification

PTY tests cover real command input, TTY dimensions, Ctrl+C, process reuse, stale viewer tokens, duplicate starts and saved layout references. An opt-in Herdr test uses a disposable XDG configuration to create, detach, reattach and stop a real named session. The isolated Electron test covers terminal panes in Study, Practice and Notes and Herdr's native TUI in the pane.
