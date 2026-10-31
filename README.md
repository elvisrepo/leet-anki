This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Optional desktop app and browser pane

Run `npm run desktop` to open the existing app beside a built-in Chromium browser pane (Google by default). It reuses your running local app, or starts the normal development server and its workers if needed. The web version remains available. For production, run `npm run build` followed by `npm run desktop:start`.

The pane supports tabs, address entry, back/forward, reload, resizing, hide/show, and open-in-default-browser. Stopped Solve recordings have a Preview button that opens a full-size player with native controls; closing it preserves the local recording until the attempt is logged or the recording is discarded. Website logins persist in a separate Electron profile; Chrome's sign-ins, preferences and unsaved drafts are not copied. Saved study data still uses the same database and files. Microphone and screen recording have native permission/source dialogs; actual device quality and ChatGPT sign-in still require a desktop check. This is a source-based prototype, not a packaged installer.

See [desktop implementation and compatibility](docs/system-design/desktop-browser.md) for startup, profiles, security boundaries, recording behavior and verification.

## Browser bookmarks and extensions

**Send to Study:** click **Study +** in the browser tab bar, or right-click a page
and choose **Send page to Study…**. Review its prefilled title, URL, and suggested
type, then choose a Study topic or Unfiled. Adding saves the material without
navigating away from the current workspace; choose Open material when ready.
Topic materials use the existing shared notebook.
If page text is selected, **Include selection in notes** is checked by default.
The preview shows what was captured; saving keeps headings/lists as formatted text
and code snippets as separate code blocks, with a source link. Selection notes
append to a topic notebook or belong to the unfiled material. Uncheck the option
to save only the link. With no selection, Send to Study keeps its link-only behavior.

**Reopen closed tab:** press **Ctrl/⌘+Shift+T**, use **↶** beside the + tab button,
or choose it from a tab's right-click menu. The last 20 closed tabs can be reopened
in reverse closure order during the current desktop session, including their pin
status and strip position. The shortcut also brings back the browser pane after
its last tab is closed.

**Site zoom:** click the percentage beside Extensions to choose 50–200%, or use
Ctrl/⌘ +, −, and 0 in the browser pane. Zoom is remembered per site and shared
by matching browser tabs. Resetting to 100% removes that site's saved setting.
App panes and the desktop toolbar keep their own scale.

**Pinned tabs:** right-click a browser tab and choose **Pin tab**. Pinned tabs
stay compact at the front, without a close ×, and return on the next launch.
Right-click to **Unpin tab** or deliberately **Close tab**. Keyboard users can
focus the tab and press Shift+F10. Pinning keeps the existing page and history.

**Find in page:** focus the desktop browser pane and press **Ctrl/⌘+F**. Enter
search text to see the current/total match count. Enter or ↓ finds the next match;
Shift+Enter or ↑ finds the previous one. Escape closes the bar. Each tab keeps
its own search while open; the app's editor search shortcuts remain separate.

In the desktop browser pane, use **☆** beside the address, or **Ctrl/⌘+D**, to save
the current page. The toolbar below the address shows links and folders. Use
**Bookmarks** to add/edit/remove links and assign folder names; right-click a
toolbar link for Edit, Remove, or Open in new tab. Ctrl/⌘-click opens a new tab.

Use **Extensions → Load unpacked extension** to select a folder containing
`manifest.json`, then review its requested access before enabling it. The manager
supports enable, disable, remove, and popup/options pages when declared. Enabled
extensions reload on startup from their original folders. Chrome Web Store and
`.crx` installation are not supported; compatibility depends on Electron's subset
of Chrome extension APIs. Extensions run in the external browser session, separate
from the app session. See [browser tools](docs/system-design/browser-tools.md).

## Quick Capture

In the desktop top bar, click **+ Capture**, or press **Ctrl/⌘+Shift+Space** while
LeetAnki is running. The floating window accepts text, links, and one pasted or
uploaded image (up to 5 MB). Choose **Notes · Inbox** to create a note in the Inbox
folder, or a **Study** topic to append blocks to its shared notebook. Save with
**Ctrl/⌘+Enter**; Open saved capture brings it into the main workspace. Closing or
pressing Escape hides the window. Its unsaved draft, including the image, stays
locally in the desktop profile; saved captures use the normal database and backups.
If the global shortcut is unavailable, the top-bar button still works. The web
version can also open `/capture` in a separate browser tab.

In the desktop browser pane, select page text and right-click **Capture selected
text…**. Quick Capture opens with the passage, page title, and source URL. Existing
draft text and images are preserved; another selection appends to the same draft.
Choose Inbox or a Study topic, then save explicitly. The menu action is for page
text rather than editable fields.

See [Quick Capture design](docs/system-design/quick-capture.md) for storage and behavior.

## Continue work on Today

Today shows a compact **Continue where you left off** row with at most three links:
the most recently saved Practice work or attempt, last opened Study material, and
most recently edited Note or Journal entry. Study opens the saved chapter and PDF
page or video timestamp with the existing shared topic notes. Trashed sources and
empty automatic journal entries are excluded; areas without saved work are omitted.
This uses existing saved metadata and needs no migration or browsing-history log.

## AI solution insights

- After saving a coding attempt, open **AI insights** in its history, or **Review last attempt** in the solve workspace. Review the saved inputs and explicitly choose to send them to Gemini. Code/comments, the problem statement, sketch image/text, and elapsed time are used; recordings are not sent.
- Add `GEMINI_API_KEY` to the server's `.env`. The default model is `gemini-3.5-flash-lite`; set `GEMINI_INSIGHTS_MODEL` to another image/structured-output-capable model available to your key if needed. The key never goes to the browser or JSON backups.
- Apply migrations with `pnpm db:migrate`. Normal `npm run dev` and `npm start` supervise both Next.js and the review worker. If running Next.js directly or on separate hosting, also run `npm run insights:worker` on a persistent Node.js host with the same database/environment. The panel reports an offline worker; queued requests survive navigation.
- Defaults protect free-tier usage: **ten provider requests per UTC day**, at least **60 seconds apart**, one concurrent request, **12,288 output tokens**, and **no automatic provider retries**, including after a crash or ambiguous timeout. Set `GEMINI_INSIGHTS_DAILY_LIMIT` to change the application cap. Google's own quotas still apply, and the app cannot guarantee free-tier availability. Failed calls count toward the local budget; deleting reviews or restoring JSON does not reset it.
- Feedback uses the complete Tech Interview Handbook rubric, including its basic/advanced signals and band descriptions. Policy `tih-thorough-v3` asks for four substantive dimension explanations, 1–4 scores (Strong no hire → Strong hire), a computed dimension total and separate holistic overall rating, next-band guidance, complexity comparisons, and three prioritized next actions. It does not require a 21-entry criterion checklist or citations for every observation; references are optional, and supplied references are validated. Unobservable signals are identified; earlier qualitative and checklist reviews remain readable. The review does not run code, certify correctness, infer a solving timeline, or change scheduling/outcomes. Choose code-only review if the sketch is missing or too large to render legibly. Restart the worker after changing its code; Next hot reload does not reload that separate process. Its startup log identifies the active policy.
- Saved results, frozen input and bounded PNG artifacts are in PostgreSQL and included in portable backups. Imported pending jobs are marked interrupted, so restore does not trigger API use. Regeneration is explicit and retains previous versions.
- See [AI insights design and implementation](docs/system-design/ai-solution-insights.md) for contracts, limits, worker operation, and verification.

## Reminders

Daily email digest (due count, overdue warning, streak) via Resend:

- Set `RESEND_API_KEY` and `REMINDER_TO_EMAIL` in `.env` (see `.env.example`).
- Send manually: `pnpm remind` (add `--force` to resend the same day).
- HTTP trigger: `GET|POST /api/reminders/send` (add `?force=1` to bypass the once-a-day dedupe). Send it at your preferred time with cron/systemd, or deploy and let Vercel Cron fire it — `vercel.json` schedules 16:00 UTC daily (~18:00 Europe/Rome in summer). Protect deployed calls with `CRON_SECRET`.

## Journal

A free-form log of what you did, under the **Journal** tab:

- **Automatic daily journal:** `npm run dev` / `npm start` supervise a daily-journal worker alongside the app. It prepares one blank entry for the current date in Settings’ timezone, checks every minute, and continues even when the browser is closed while the server is running. Journal also checks on opening, every visible minute, and when returning to the tab. Use **Today’s journal** to jump straight into writing. Existing entries for the date are reused without changing their title or content; extra manual entries remain available. Trashed entries count as already created and are not automatically restored. If the server was stopped, the current day is prepared on restart; missed days are not backfilled. Run `npm run journal:daily` separately if you launch Next directly instead of using the app supervisor (or add `-- --once` for a single check).

- Entries are dated (multiple per day allowed) with an optional title and an ordered stack of **text**, **code**, **drawing** (Excalidraw), **image**, **video** (YouTube/Vimeo) and **problem** blocks, with reorder/remove controls.
- Entries with content open in a **read view** (Edit/Done toggles): text blocks use a **rich-text editor** (Tiptap) with Bold/Italic/Strikethrough, headings, bulleted/numbered lists, quotes, inline code, links and clear-formatting controls; the editor stores Markdown, so the read view still renders GitHub-flavored markdown (headings, lists, bold, inline code, tables, links) and existing Markdown entries open directly in the editor. Code blocks are syntax-highlighted (highlight.js) with a language picker in the editor, and problem blocks show a live difficulty/status card linking to the problem page (`+ Problem` searches inline).
- In the read view, click a block once to select it: an accent ring and a floating toolbar appear with move up/down, edit, delete and a more menu (duplicate, move to top/bottom). Double-click a text, code or image block — or use the pencil for any block — to edit with that block focused; linked problem cards and videos keep their normal click behavior once selected.
- Hover over a block to reveal centered **+ Code**, **+ Text**, **+ Drawing**, **+ Image**, **+ Problem**, and **+ Video** controls along its top and bottom edges. On small screens, **+ Add block** opens the same six choices. Image uses the shared uploader, Problem opens search, and Video accepts YouTube/Vimeo links. They insert above or below that block and open the new block ready to type; selecting a block also reveals the buttons on touch screens.
- **Notebook editing across Notes, Journal, Study, Solutions and behavioral stories:** saved blocks start in preview. Double-click a block, press Enter on a focused block, or use Edit to open only that block; several deliberately opened blocks can stay in edit mode. Shift+Enter explicitly saves through the document's existing save controller, renders the current block, and selects the next block. If it is the last block, it creates/focuses a new text block, or a code block in the same language. Failed saves keep the current block open and do not advance. Done saves and returns that block to preview. Shift+Enter never executes Python.
- **Code block editors:** edit mode lazily loads the existing prepared Monaco editor, with indentation, bracket matching, context menu, search, a single toolbar with Run and an Auto suggestions toggle, a taller drag-resizable editing area, and native fullscreen that preserves the editor model/undo history. Supported languages use syntax grammars; the focused Python block reuses browser-local Pyright completions/diagnostics. Blocks have separate disposable models and a Python service only while focused. Reading uses highlighted previews; models and workers are released when editors close. This does not change stored code or Markdown. After editing the prepared runtime, run `npm run prepare:python-language` and reload.
- **Python code blocks are executable**: a `▶ Run` button runs them in your browser via [Pyodide](https://pyodide.org) (loaded from a CDN on first use — needs internet, then browser-cached). stdout/stderr/tracebacks appear under the block; runs are killed after 12s. Output is ephemeral and never saved to the entry.
- Autosaves title, blocks, tags, and pin state together after a 900 ms debounce. Browser drafts survive reload in the same tab; failed saves offer Retry, and recovery offers Restore draft or Use saved entry. Recovered drafts stay local until Save recovered draft or another edit. Journal also rejects stale saves from other tabs: load the latest entry or keep your draft as a separate entry with the same date, blocks, tags, and pin state. Images can be uploaded or pasted anywhere on the editor page, are stored in Postgres (`journal_assets`) and served via `/api/assets/[id]` — 5MB per image, 10MB per entry, 4MB per drawing, 50k characters per code block.
- **Journal Trash:** use Move to Trash in the entry header, then open Trash from the Journal header to restore or permanently delete entries. Trash preserves date, blocks, images, tags, pins, and stable links, and is included in backups. Apply migration `0025_journal_trash` with `npm run db:migrate`.
- "New entry + today's activity" (or "Insert this day's activity" in the editor) pre-fills a text block summarizing that day's attempts: outcomes, minutes logged and streak.
- The list page has a **calendar**: days with entries are marked (entry counts in the tooltip) and clicking a day filters the list to it ("Show all" clears it). An empty past day offers New entry buttons dated that day; month switching is instant and offline (client-side over the fetched list).
- Entries and their images are included in portable backup export/import (with image bytes embedded as base64) and are preserved by `pnpm reset`.

## Connected notes

- Standalone notes keep unsaved browser drafts in IndexedDB, including code and complete drawing scenes. Failed saves offer Retry; reopening the note in the same tab offers Restore draft or Use saved note. Recovery stays local until Save recovered draft or another edit. Browser drafts supplement server backups; clearing site data removes them. Standalone Notes reject stale saves from other tabs or devices. On conflict, saving pauses: load the latest saved version or keep your draft as a separate note for comparison and merging.
- **Markdown export:** use Export Markdown in a note or journal header, or Settings → Backups & data → Export as Markdown for a bulk ZIP. Includes saved Notes/Journal Markdown, tags/dates, folders, image files, and editable `.excalidraw` attachments with embedded images. Links between included documents become relative file links. Unzip before opening as an Obsidian vault; drawings need Excalidraw or its Obsidian plugin. Trash and unsaved browser drafts are excluded; external media remain links. Export limit: 500 MB. This reading copy is separate from full app backup/restore.
- **Notes Trash:** use Move to Trash in Properties, then open Trash from the Notes header to restore or permanently delete a note. Trashed notes retain blocks, images, tags, folder, pins, and stable links; they leave active search and graphs. Backups include Trash. Apply migration `0024_note_trash` with `npm run db:migrate`.
- The Notes landing pane shows pinned notes and recently edited notes. Pin/unpin from a landing row or the open note's header; pins are stored in PostgreSQL and included in portable/database backups. Pins do not change note edit dates, tags, or graph links. Apply migration `0023` with `pnpm db:migrate`.
- Open **Notes** for standalone block documents, nested folders, tags, and search across note/journal/solution text and code. Notes reuse the journal's rich text, runnable code, drawings, image uploads, videos, and problem cards.
- The Notes workspace has a document explorer, an editor, and a **context sidebar**. Connections is the default tab; Graph, Outline, Properties, and Related are also available. Graph stays in the sidebar while you write. Outline follows live Markdown headings; Properties edits title/folder/tags through the same autosave queue; Related suggests unlinked documents sharing tags without creating graph edges.
- Drag the sidebar divider or use its ArrowLeft/ArrowRight keys to resize it (Home/End choose the bounds; double-click resets the width). Width and collapsed state are remembered. Narrow screens use a modal drawer with keyboard focus containment and Escape to close. **Graph** in the header opens that sidebar tab.
- Type `[[` in **Write** mode to search documents or create a new note. Selecting text and typing `[[` surrounds it with paired brackets. Pressing Space immediately after a completed `[[Title]]` creates the note if needed and converts it to a stable link; an existing matching document is reused. Ctrl/Cmd-click a link to follow it while editing. Selecting a suggestion inserts a stable internal link. **Markdown** mode shows source beside a live preview; `[[Title]]`, `[[note:id|alias]]`, and ordinary internal Markdown links are recognized. Duplicate titles require selecting the intended document; links inside code or escaped syntax stay literal.
- Links to deleted/unavailable notes and journal entries display as plain, non-navigating text in reading and rich-text editing views. The stable reference stays saved so restoring the original from Trash reconnects it without rewriting your content. Link status refreshes after local changes, between tabs, and when returning to the app.
- Connections panels show outgoing links, backlinks, and unresolved references on notes, journal entries, and solutions. Renaming a note preserves saved links. Solutions open directly in their tab when followed from Notes.
- **Graph** reuses React Flow with a D3 force layout: choose the global graph or a document's local graph, filter by type/tag/folder/search, and click a node to open it. Unlinked catalog problems are hidden by default; **Show all problems** includes them and **Hide isolated nodes** removes documents without a visible connection. Notes, journals, and solutions remain visible by default even when isolated.
- Graph lines represent explicit wiki/Markdown links or inserted problem cards, with backlinks derived automatically. Solutions do not get an automatic edge to their parent problem. Reciprocal links share one visual edge with arrows in both directions; shared tags never create edges.
- Problem pattern tags are available in the tag filter and note tag suggestions. Solutions inherit their problem's pattern tags without copying metadata into the solution record. Clicking a tag in a Connections panel opens matching documents; use a direct link when you want a graph connection.
- Notes, folders, tags, stable IDs, and images are included in portable/database backups. Backups that predate notes leave existing notes untouched. New journal exports preserve entry IDs so internal links survive restore.
- `npm run test:knowledge-db` creates a disposable local database for reference/image/backup restore checks, then drops it; it requires a PostgreSQL account with CREATE DATABASE permission.
- The catalog is loaded on demand and searched in the browser; graph/reference data is refreshed after saves. Images continue to live in `journal_assets`. Apply the new migration with `npm run db:migrate`.

## Today dashboard

The dashboard shows the selected list's roadmap on the left, with its solved-progress ring, difficulty totals, and list selector on the right. A compact row in the progress card shows the number of reviews due across all lists and links to Review. The practice calendar sits below the progress card. On narrow screens the panels stack vertically. Problem progress remains shared across lists.

## Navigation and practice

- Primary navigation is Today, Practice, Study, and Notes. Journal, Analytics, and Settings are available in the desktop header and the mobile More sheet. Mobile uses five fixed buttons without horizontal scrolling; the sheet supports keyboard focus containment, Escape, and focus return.
- **Global search:** click Search in the header or press Ctrl/Cmd+K. Search notes, journals, Study notes/topics/materials, PDF highlights/comments, problems, personal solutions, saved working code, recall cards, and mistakes. Filter by type; use ↑/↓ and Enter to open a result, or Esc to close. Results jump to the matching block, card, mistake, or PDF page; video materials resume their saved position. Search loads only while open and excludes trashed documents/materials. Unhighlighted PDF text and video transcripts are not searched. See [Unified search](docs/system-design/unified-search.md); apply migrations with `npm run db:migrate`.
- Practice has visible Coding, System Design, and Review sections. `/problems` lists coding problems and retains the selected NeetCode/Blind 75 list; `/system-design` lists all design prompts independently of that list. Existing problem/workspace URLs still work, and old `topic=system-design` catalog bookmarks redirect to the new page while preserving filters.
- Coding and design catalogs reuse the same filters/table and query by the problem's track, including their topic counts. Due reviews and existing global summaries keep their original scope.

## Study library

Study is organized as **topics → ordered materials → chapters/sections**. Create a topic with a title and description, then add any mix of PDF books, YouTube videos/playlists, course links, Google Docs, and Sheets. Each topic has one **shared topic notebook** using the existing block editor. Switching between its PDFs, videos, documents, or chapters keeps the same notes in the right pane. Notes, tags, recoverable drafts, outline, backlinks, and graph all use that topic notebook. Highlights and reading/playback positions remain specific to the selected source. A topic's left contents list expands into chapters, supports material ordering with ↑/↓, and records whole-material completion separately from chapter completion. Only the selected source loads. Opening Topic notes without a source uses the full notes area and supports the same optional context sidebar. Topic settings edit the title and description.

Drag a material's ⠿ handle in the left contents pane to set its place in the learning sequence. The existing ↑/↓ buttons and Alt+Arrow up/down on the handle also work. Clear the contents search before dragging. Ordering stays within the current topic (or Unfiled).

Topic cards and Topic notes offer **Continue** for the most recently opened unfinished material, **Start** for the first unfinished material when none has been opened, or **Revisit** when all are complete. **Next material** follows the saved sequence and opens that material's saved chapter and reading/playback position. Navigation saves pending notes, highlights, and positions first; it does not automatically mark materials complete.

Use the material's topic selector or Study → Show all materials to move existing items without recreating them. Unfiled items remain directly accessible. Migration `0027_solid_dreadnoughts` adds topic membership, description, order and completion metadata, converts existing nonempty collection labels into topics, and creates overview notes without changing existing material/unit IDs or their content. Apply it with `npm run db:migrate`. A nonempty topic must have its materials moved or trashed before the topic can be trashed. Topic metadata, membership, order, completion, overview notes, and materials are included in backups; older backups restore their materials as unfiled.

Migration `0028_shared_topic_notes` copies saved material/chapter blocks into the topic notebook under source headings, assigns fresh copied block IDs to prevent collisions, and keeps the original notes available through **Earlier material notes**. Existing drawings and image references remain intact. Copies respect the editor's existing 200-block/10 MB limits; larger collections retain their earlier notes without truncation. Topic notes stay with their topic when a material moves or is deleted. Switching sources flushes notes before navigation and restores the topic notebook's scroll position for the browser session. Earlier-note links in search/graph open `notes=material`; ordinary source/chapter links open the shared notebook. Unfiled materials continue to use their own notes. Apply the migration with `npm run db:migrate`; backups include both shared notebooks and earlier notes.

Study → Add material now includes **Google Docs** and **Google Sheets**. Paste the original Google file link and, optionally, a published preview link from Google's **File → Share → Publish to web**. The published view appears in the source pane beside the existing block notes and optional context sidebar. Google supports read-only published embeds. **Open editor window** opens the saved original edit/share link in a separate window, requesting the right half of the screen; the browser controls the final size and placement. Popup-blocking feedback offers the existing **Open in Google Docs/Sheets** link as a fallback. A published-only URL cannot be converted into an editor URL; save the original file link when adding the material. **Refresh preview** reloads the embedded view after edits, though Google's republishing can take a few minutes. Private files stay link-only until you explicitly provide a published URL; the app never publishes files, changes sharing permissions, or requests Google account access. Publishing may expose the source to a wider audience, so use link-only mode for private documents. Add sections for separate note documents; a section's source URL can select another Google file or a published preview of the same type. Sources, section links and local notes survive backup/restore, but Google-hosted file contents are not copied into app backups. No database migration or Google API key is needed. See [Google's embedding guidance](https://support.google.com/docs/answer/183965).

Study materials retain their saved chapter/page or video position when opened from a topic or the unfiled list. Search by title, topic, or chapter, filter by material type, and use Add material to upload a PDF or add a course. Opening a material brings up the existing Source + Notes workspace. Study Trash is available from the library and workspace headers: materials retain their PDF, chapter notes, highlights, and progress until permanent deletion. Chapters can also be trashed individually after their children; restoring a material leaves previously trashed chapters in Trash. Backups preserve these states. Apply migration `0026_study_trash` with `npm run db:migrate`. Chapter and lesson notes keep recoverable browser drafts of blocks and tags. After reload, choose Restore draft or Use saved notes; failed saves offer Retry save. Restored drafts remain local until Save recovered draft or another edit. Study notes reject stale saves from other tabs without treating reading progress as a notes conflict; load the latest notes or keep your draft as a separate copy in Notes.

## Development checks

Startup reuses prepared Monaco/Python, PDF, and Excalidraw assets when their sources, transitive dependencies, and generated outputs are unchanged. Fingerprint manifests live in `node_modules/.cache/leet-anki-assets/`; changing dependencies or deleting an output automatically regenerates the assets. After editing `lib/monaco-editor.ts` during a running development session, run `npm run prepare:python-language` and reload the page. After editing `lib/excalidraw-runtime.tsx`, use `npm run prepare:excalidraw` and reload. Excalidraw runs in its own browser React root inside the canvas container, with plain props/callbacks connecting it to the app; no React elements or contexts cross that boundary. The same self-hosted runtime handles AI sketch PNG export. Its production modules, stylesheet and fonts are served under `/excalidraw/`, keeping the large drawing dependency out of Next's route compilation. Tailwind scans only `app`, `components`, and `lib`, and Next's development-only lazy dynamic imports defer tools and editors until used. The solution editor is loaded when its tab first opens.

Next dev still compiles each application route on its first visit. Its in-memory cache keeps later navigation fast. Development disk caching is disabled by default: the local trace showed 95 seconds setting up the bundler and 69 seconds persisting a 1.9 GB cache, alongside substantial filesystem I/O stalls. Disabling it in an isolated development run gave first server responses of 2.1 seconds for Study, 0.72 seconds for the dashboard, 1.62 seconds for Solve, and 1.09 seconds for Notes; a repeat Study request took 54 ms. These are server response measurements, not full browser loading times or guaranteed timings on every machine. To compare persistent caching on faster storage, set `NEXT_DEV_DISK_CACHE=1` before starting dev. Production build caching is unchanged, and existing generated caches need not be deleted. For everyday studying without development compilation waits, use `npm run build` followed by `npm start`.

- `pnpm typecheck` runs `next typegen` before TypeScript, so it works on a fresh checkout without starting the dev server or creating a production build.
- `pnpm lint` and `pnpm test` run the static checks and unit tests. Leave `DATABASE_URL` unset for the unit-only run; older database tests use its presence to decide whether to run.
- `pnpm test:knowledge-db` uses the configured PostgreSQL account to create a randomly named disposable database, apply every migration, run practice catalog, image cleanup, knowledge index, Study/backup restore, and AI persistence checks, and drop the database afterward. AI tests use a test provider and do not call Gemini.
- GitHub Actions runs these checks with PostgreSQL 16. Its `DATABASE_URL` is scoped to the isolated test step so ordinary unit tests cannot alter the service's admin database.

## Solve workspace

Coding problems have a **Solve** button (problem page → *Solve*) that opens a split-screen workspace:

- Left pane: **Description** and **Solution** tabs. Solution starts empty and saves your own blocks per problem using the journal editor: rich text, code (including Python execution), drawings, images, videos, and problem links. Blocks can be reordered or removed, autosave independently of your coding draft, and are included in backups. Apply database migrations with `npm run db:migrate`.
- **Techniques tab:** beside Framework, read all 11 complete Tech Interview Handbook techniques for finding solutions and optimizing time/space complexity. Use the grouped selector or Back/Next; your selection stays when switching tabs. Content is bundled locally and loads on first use. The MIT-licensed source, examples, attribution, and permission notice are included; regenerate after source updates with `node scripts/prepare-interview-techniques.mjs`.
- Description tab: the problem statement, fetched from LeetCode (unofficial GraphQL endpoint), sanitized and cached in the `problem_descriptions` table. Examples keep LeetCode's boxed layout (inline code chips, left-ruled example blocks, bulleted constraints), and the cached response also carries the **Python 3 starter snippet** shown under the statement with a *Copy* button. **Refresh** re-fetches both; if LeetCode is unreachable the pane falls back to an *Open on LeetCode* link.
- Middle pane: an Excalidraw scratch board that autosaves per problem (same storage as system-design whiteboards), so your sketch is waiting on the next visit. Coding and system-design boards reject stale saves from other tabs. On conflict, Load latest or Keep a copy in Notes; the copy includes embedded drawing images. Recovered drawings wait for Save now or another edit.
- Right pane: a **Python 3 editor** (CodeMirror) that autosaves a draft per problem in `problem_code`. *Run* executes in the browser via Pyodide; *Debug* supports gutter breakpoints, Continue / Step over / Step in / Step out, with Output and a combined Debug panel (Variables and Call Stack) plus highlighted paused/error lines. The editor header has A−/A+ text-size controls (80–180%, remembered); they scale only the code pane, not the rest of the app. The Debug panel lists every frame and its locals together in one view; drag its top edge (or focus it and use ArrowUp/ArrowDown) to resize it, and double-click the edge to reset. Clicking a frame jumps the editor to that frame's current line and updates the Variables view, so you can inspect caller and callee states. Pauses replay the script from the start and skip already-visited stops, so stepping is deterministic for normal LeetCode solutions; runs are killed after 20s. A `?` control next to *Debug* and *Visualize* opens a short comparison of the two (when to use each and why). *Visualize* opens an embedded [Python Tutor](https://pythontutor.com) with the current code plus an editable top-level call. It suggests and appends a call when the code doesn't already invoke the selected function, so class-only LeetCode skeletons get a driver without duplicating code that already runs itself. Python Tutor executes the code on pythontutor.com. Everything else stays local — code is never sent to LeetCode. Python Tutor limits apply: ~2,000 characters of code, a ~5,600-character link and 1,000 execution steps.
- **Interview framework:** the *Framework* tab beside Description and Solution shows the six-step during-interview checklist from the [Tech Interview Handbook](https://www.techinterviewhandbook.org/coding-interview-cheatsheet/) inside the left pane. All checks, notes, examples, and links are preserved. Use the numbered steps or Back/Next; switching tabs keeps your current step.
- **Timer:** pick 15, 20 or 30 minutes in the workspace header and press *Start*; the countdown survives reloads. When it reaches zero, a prompt offers the LeetCode hints/solution or *Keep going* (the clock switches to overtime). Logging an attempt from the workspace records the time spent — capped at the selected limit unless you chose *Keep going*.
- Both dividers are draggable and remembered; the description can be collapsed and the code pane hidden (both toggles persist). *Log attempt* opens the outcome buttons in the workspace (keyboard shortcuts `1`–`4` work too).
- Logging an attempt snapshots the current board and the current Python solution into that attempt — attempt history on the problem page gets *Sketch* and *Code* buttons that open the frozen copies read-only, and shows the time spent when a timer was running. The workspace itself keeps one working board (same sketch across attempts) with a *Clear board* button for a fresh start; cleared boards don't touch already-saved snapshots.
- **Load a previous attempt:** the code header's *Load* menu offers *Starter code* and every attempt with a saved solution; the board header's *History* menu offers every attempt with a saved sketch. Menus open on hover or click, work on mobile, and close with Escape or an outside click. Hovering or focusing an attempt shows a read-only side preview of its saved code or sketch before you commit to loading it; the preview has its own *Load* button and never changes the workspace. Previews are shown from tablet width up and fit themselves beside the menu. Loading replaces the working draft immediately and re-saves it; loading a board asks before overwriting the current sketch, then saves the restored board. Attempt snapshots stay read-only, and the code menu is disabled while the debugger is running or paused.
- **Behavioral preparation:** Practice → Behavioral provides a story bank, 24 original question prompts plus custom/company questions, many-to-many story links, and recorded spoken practice. Stories are normal block notes with existing autosave, wiki links, tags, draft recovery, and Trash. Choose STAR + Reflection, introduction, or motivation templates, or register an existing note. The practice workspace includes question/guide/rubric tabs, target level, company context, and a ten-minute audio recorder with the existing microphone tests, gain, and keyboard filters. Save an attempt to replay/download it, inspect the story snapshot used, and write a manual review across eight focus areas. No AI requests or automatic hiring scores are generated. Migration `0029_behavioral` and constraint alignment `0030_behavioral_constraints` are required (`npm run db:migrate`). Portable backups include behavioral metadata, snapshots and images, but recording files still require a separate copy of `media/attempt-recordings`. See [the design note](docs/system-design/behavioral-preparation.md).
- **Video replay:** press *Record* in the workspace header, choose the tab/window to share and allow the microphone, then *Stop* and preview before logging. The video uploads when you log the attempt and stays attached to that attempt; history gets a *Replay* button with playback, seeking and download, plus the recording length when the attempt was logged without a timer. Starting a recording also starts the solve timer if it is idle, so logged attempts carry their elapsed time. Files live outside Postgres under `media/attempt-recordings` by default (`ATTEMPT_RECORDING_DIR` overrides), capped at 2 hours / 500MB each, and are deleted with their attempt. Screen capture keeps the browser-provided resolution, requests detail-priority encoding, and budgets 3–10 Mbps based on resolution/frame rate (6 Mbps at 3440×1440/12 fps), with 96 kbps audio and a nominal two-second keyframe interval where supported. Codec fallbacks retain the quality budget. Mic settings select a physical input and include a local 15-second test with a post-processing peak meter, clipping warning, −12 to +12 dB gain, and playback. An echo-cancellation toggle allows headphones-only comparisons, retaining separate on/off samples. A second toggle disables browser noise suppression and automatic gain together to compare processing artifacts, while keeping our keyboard filters unchanged. Samples are labeled with both requested modes and the browser-reported settings when available, and up to four combinations can be compared. Both selected settings also apply to new solve recordings. Gain changes apply live during a test and to subsequent solve recordings in the current workspace; test clips stay in browser memory and are discarded when the Mic menu closes or the selected input changes. Tests stop automatically, release all capture resources, and never upload audio. Capture and test reuse the same processing graph; capture requests mono speech with echo cancellation, noise suppression and automatic gain control. Only the microphone is recorded, with no system audio or local monitoring. A mono fourth-order 140 Hz high-pass filter plus a focused 12 dB cut around 80 Hz reduces low-frequency desk/keyboard thumps before encoding; it can slightly thin very low voices and does not remove all keyboard clicks. Browser/device support and room acoustics still affect echo reduction. Sharper video is larger: recording stops near 480 MB, reserving space below the 500 MB hard cap for the final chunk; log the attempt to save it. WebM duration metadata uses the existing duration writer on a bounded header, then reattaches encoded clusters as Blob slices, avoiding whole-file reads for ordinary large streaming recordings. The wider replay dialog keeps fullscreen controls available. These changes affect new recordings; previously encoded blur cannot be recovered, and originals are not rewritten. The replay captures whatever is on screen, so clear the board/code first if you want a from-scratch replay.
- On narrow screens the panes become Description / Board / Code tabs.

## Python editor assistance

The solve pane uses **Monaco Editor** (the VS Code editor) with browser-local
**Pyright** through `monaco-pyright-lsp`. Right-click the code for Go to Definition,
Peek, Rename Symbol (F2), Change All Occurrences, clipboard actions, and the
command palette (F1). Python completions prioritize names in the current scope;
unrelated auto-import suggestions are disabled. Hover code and error squiggles
for Python type information and diagnostics.

**Auto: On / Off** controls automatic suggestions and is remembered in this
browser. When off, Ctrl+Space still requests suggestions manually. Tab or Enter
accepts a selected suggestion. Python uses four-space indentation, automatic
indentation after block headers, Tab/Shift+Tab indentation, matching brackets
and quotes, and active indentation guides. Standard Monaco find/replace,
multiple cursors, code folding, undo/redo, and keyboard commands are available.

An editor-only import supplies common platform types (`List`, `Optional`,
`ListNode`, `TreeNode`, and `Node`). This import is never saved or executed;
standalone scripts still require their own imports and node definitions.
Existing draft autosave, attempt history, recording, and Run/Debug controls are
preserved. Debug breakpoints use Monaco's glyph margin and paused/error line
decorations.

`npm run prepare:python-language` prepares a minified, self-hosted Monaco ESM
bundle, stylesheet, font, editor worker, and the packaged Pyright worker/licenses
in `public/monaco/` and `public/python-language/<version>/`. The editor includes
Python and the full editor UI, without unrelated language services. Next.js loads
this prepared module on demand instead of compiling Monaco for the solve route.
Installation, development and build scripts run preparation automatically;
generated assets are ignored by Git. All editor assets are served by this app. Language analysis runs locally without executing code or
sending it to an external service. A loading status and Retry action handle
worker startup failures.

## Backup & reset

- **Full database backup:** `pnpm backup` dumps the Postgres database (custom format) to `backups/leet_anki-YYYY-MM-DD-HHMMSS.dump` and keeps the newest 14 (`BACKUP_DIR`, `BACKUP_KEEP`, `DB_CONTAINER`, `DB_USER`, `DB_NAME` env vars override the defaults). Replay videos are files outside Postgres, so copy `media/attempt-recordings` (or `ATTEMPT_RECORDING_DIR`) alongside the dump. Copy both off-machine for real safety — they live on the same disk as the database.
- **Restore:** `pnpm restore backups/leet_anki-….dump --yes` replaces the current database contents from a dump (`pg_restore --clean --if-exists --single-transaction`, so a failed restore rolls back). The dev server can stay running; stop it if a restore fails with lock errors.
- **In-app backup/restore:** Settings → *Database backup* lists the dumps in `backups/`, creates new ones, downloads them, and restores after a confirmation dialog — same format, retention and atomic restore as the CLI, but it needs Docker with the database container running.
- **Export:** Settings → *Download backup* (or `GET /api/export`) streams a ZIP archive with `manifest.json` and original binary PDFs under `study/`. Limits: 10 GB total, 500 MB metadata, 100 MB per PDF. The metadata includes settings, progress, attempts (with their per-attempt code and board snapshots), system-design whiteboards (`designBoards`, one entry per board, keyed by problem slug like everything else) and journal entries (`journalEntries` + `journalAssets` with image bytes as base64; asset references are remapped on import). Legacy pre-video narration audio is still embedded as base64 under the 60MB per-recording limit; screen videos are local files and are **not** in the portable export. Board scenes are capped at 4MB each, matching the whiteboard autosave limit; attempt code is capped at 200k characters. Python drafts in `problem_code` are only in the full database dump, not the portable export; replay videos are only in the recording directory.
- **Import:** Settings → *Restore from a backup* accepts ZIP archives and older JSON files (up to 500 MB), previews metadata locally, and streams the upload. PDFs are staged and checked before committing database changes; a failed transaction preserves existing files. Import replaces progress, attempts and settings, and **deletes existing local replay videos** because videos are not in the JSON payload. `designBoards` and `journalEntries` are replaced too **when the backup contains those fields**; backups exported before they existed leave your current boards/journal untouched.
- **Reset:** `pnpm reset` clears attempts, attempt recordings (including unattached drafts and their video files), progress and the reminder log (for cleaning up simulated data) and **preserves design boards, journal entries and Python drafts** (`problem_code`), problems, topics and settings. Attempt sketch/code snapshots and replays live with their attempts, so reset clears those with them; the working boards they came from stay.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Problem lists

The dashboard selector switches between NeetCode 150 and Blind 75. The URL's `list`
parameter takes priority over the selection remembered in this browser. Problems,
notes, attempts, solved status and review schedules are shared between lists.
Roadmap counts, completion, next problems and new recommendations use the selected
list; due reviews, calendar activity and streaks cover all study activity. Problems
also offers **All problems (including system design)**.

Run `npm run db:migrate` on existing installations: the additive migration creates
and backfills both lists without changing existing problem IDs or progress.
`npm run seed` also synchronizes list membership from `seed/problem-lists.json`.
Blind 75 membership matches [NeetCode's list](https://neetcode.io/practice/practice/blind75),
verified on 2026-10-23. All 75 entries reference existing NeetCode 150 problems.

## Cards and native Anki deck transfer

Open **Cards** in the main navigation for deck counts, due-card study, content
search, and card management. Space reveals an answer; keys 1–4 rate it. Rating
buttons preview the next interval. Undo last rating restores the previous FSRS
state, provided the card has not changed since that rating.

**Cards → Anki · Import / export** supports native `.apkg` packages with local
images, Basic/reversed cards and Cloze deletions, plus existing CSV/TSV tools.
Packages use the official Anki Python backend in an isolated environment:

```bash
npm run prepare:anki
```

Python 3.10+ and a supported native Anki wheel are required. The engine is
installed once, not during every dev startup. `ANKI_PYTHON` can point to another
Python environment containing the pinned Anki version. On deployment, run setup
on the server as well. The backend operates only on temporary collections and
never opens an installed Anki profile or contacts AnkiWeb.

Import previews every card and defaults to skipping duplicates. Explicit updates
keep local schedules/source links; new imported cards start fresh. Native package
export includes uploaded image bytes. Remote image links remain remote. Custom
Anki templates import as rendered Basic questions/answers; interactive templates,
image occlusion, audio/video attachments and scheduling synchronization are not
full-fidelity transfers. See [active recall design](docs/system-design/active-recall.md).

## Coding Analytics

Analytics follows the selected NeetCode 150 / Blind 75 list and excludes System
Design problems. It separates problems practiced from independently solved
problems. Hints and viewed solutions count as practice; Independent attempts set
the canonical solved date. Assisted-outcome counts group each problem by its
strongest logged outcome, without counting repeat attempts as new problems.
Click a headline count to inspect its searchable problem list, logged attempt
counts, last practice dates, review due dates, and links back to practice.
Canonical independent progress stays in the independent group even when detailed
attempt history was omitted from a restore.

The solved history uses canonical progress dates in the configured timezone,
including restored progress without attempt logs. Weekly activity counts all
coding attempts, not only repeat reviews. Charts stop at today; a problem becomes
overdue the day after its review due date. Historical backlog is reconstructed
from attempts, so missing imported attempt history cannot be reconstructed.

## Daily desktop launch (Linux)

Run `npm run desktop:install` once, then open **LeetAnki** from your application
menu or desktop shortcut. It uses a production build on localhost:3210, avoiding
development compilation during normal use. PostgreSQL must already be running.
After code changes, use **Settings → Desktop app → Open desktop updates → Build update**, or run `npm run desktop:build`, then close LeetAnki and reopen it. The update window also lets you select the previous web app build; `npm run desktop:rollback` is the terminal fallback.
See [desktop daily-use setup](docs/system-design/desktop-daily-use.md) for logs,
updates, and the distinction between saved data and browser-local drafts.

## Portable workspace backups

Use **Settings → Backups & data → Workspace backup** for saved application data,
PDFs, coding/behavioral recordings, working code, and desktop layout in one ZIP.
**Check contents & size** inventories the current workspace. Choosing a backup
previews its contents before replacing data; desktop layout restoration is optional
and applies after reopening Electron. Older ZIP/JSON backups remain readable.
Save your work and log active recordings before export. Browser sign-ins, connection
secrets and unsaved drafts are excluded. See [workspace backups](docs/system-design/workspace-backups.md)
for limits, consistency, and recovery details. Raw database snapshots remain a
separate advanced option.

System Design’s **Framework** pane now includes a nine-phase runbook, detailed output checklists, spoken prompts, pitfalls, an inline Playbook, and a Scale gate calculator. Its timer remains connected to the workspace and attempt logging. Older seven-phase reviews remain readable. See [Design runbook](docs/system-design/design-runbook.md).

Text blocks support **Text color** and **Highlight** in the Write toolbar. Select text and choose one of seven colors. Use **Default text** or **No highlight** to reset either independently. Formatting is retained in saved blocks, previews, Markdown export, and tagged recall-card Anki round trips.

Text blocks also support **Callout ▾** (Note, Tip, Warning, Example, Mistake) and **Section**. Select paragraphs to wrap them, name a section in the inline title field, and save. Preview sections fold by clicking their title. **Rename section**, **Unwrap section**, and **Remove callout** retain the body text. These sections organize content inside a text block.

The text toolbar now includes **☑ Checklist** and **Table ▾**. Choose table dimensions, then use Table tools inside a cell to add/delete rows or columns, remove the table, or continue writing below it. Tab and Shift+Tab move between cells. Checklist states and tables are retained in saves, previews, Markdown exports, and Anki HTML round trips; edit a block to change its checklist items.

**Rich text blocks** combine writing and inline images. Use **Image**, paste a screenshot, or drop images inside Write. At the start of a paragraph, type `/code` or `/drawing` to add a specialized block below, or `/image` to upload inline. Saving waits for pending image uploads; local image references are protected by cleanup and included in backup restore.

Study home now follows the supplied design: **Continue**, real recall-due totals, topic cards with source badges and section progress, and an **Inbox** for unfiled materials. Search/sort topics, use a topic's options to edit it or add sources, and choose **File them** to organize unfiled materials. Study options keeps Add material, Manage materials and Trash available.
