// Current application architecture, including the Electron desktop runtime (2026-10-29).
// Browser workers are separate runtime units shipped by the same Next.js build.
// They are not independently deployed network services.
workspace "LeetAnki" "C4 architecture of the coding practice, spaced repetition, and system-design study application." {
    model {
        learner = person "Learner" "Practices problems, reviews attempts, draws designs, and keeps a study journal."
        maintainer = person "Maintainer" "Configures the application, manages the catalog, and backs up or restores study data."

        leetcode = softwareSystem "LeetCode" "Problem statements and Python starter snippets fetched through its GraphQL endpoint." "External"
        neetcode = softwareSystem "NeetCode" "External problem explanations and links; list membership is seeded locally, not synchronized at runtime." "External"
        tutor = softwareSystem "Python Tutor" "Optional third-party execution visualization embedded in an iframe; receives the selected code and invocation." "External,Optional"
        cdn = softwareSystem "jsDelivr" "Delivers the Pyodide JavaScript, WebAssembly runtime, and Python standard library on demand." "External"
        email = softwareSystem "Resend" "Optional email delivery for daily review reminders." "External,Optional"
        cron = softwareSystem "External scheduler" "Optional Vercel Cron or host scheduler. vercel.json configures the reminder endpoint for 16:00 UTC daily." "External,Optional"
        websites = softwareSystem "External browser websites" "ChatGPT, documentation and other sites opened by the learner in the optional desktop browser pane. Google opens by default. Website sessions are separate from installed Chrome; no API integration is implied." "External"
        gemini = softwareSystem "Google Gemini API" "Optional external multimodal review of saved problem statements, code/comments, sketch images/text, and elapsed time. No audio or recording is sent." "External,Optional"

        app = softwareSystem "LeetAnki" "Single-user study workspace with optional shared-passcode protection. Canonical problems and progress are shared across NeetCode 150 and Blind 75." {
            browser = container "Browser application" "Interactive study UI, local editor preferences, diagrams, journal, and recording controls. Receives server-rendered pages and hydrates React components." "React 19, TypeScript, Tailwind CSS" {
                studyUi = component "Study dashboard and sessions" "Primary navigation groups coding, system-design catalogs, and reviews under Practice. Study topics contain ordered PDF/video/Google materials, per-material chapters, completion, and one shared topic notebook across source selections. Track-scoped catalogs share filters and counts. The selected list scopes coding roadmap and new recommendations; due reviews and streaks remain global." "React, React Flow"
                behavioralUi = component "Behavioral preparation workspace" "Story bank reuses connected block notes; original and custom questions link to stories. Ten-minute spoken practice captures an immutable story snapshot, records microphone audio, and provides manual eight-dimension self-review. No behavioral audio is sent to Gemini." "React, MediaRecorder, Web Audio"
                solveUi = component "Solve and design workspace" "Coordinates problem content, timer, attempt outcomes, code/scene snapshots, and system-design review prompts." "React"
                editor = component "Python editor" "Monaco context menu, completions, navigation, rename, four-space indentation, Auto toggle, draft autosave, and breakpoint controls." "Monaco Editor"
                languageBridge = component "Python language bridge" "Maps editor-only platform types and source positions, adapts Pyright results, prioritizes local names, and manages language-worker lifecycle." "monaco-pyright-lsp, TypeScript"
                drawing = component "Drawing canvas" "Editable Excalidraw scenes for coding sketches and system-design boards, including saved attempt snapshots." "Excalidraw"
                journalUi = component "Journal editor and reader" "Preview-first notebook blocks with per-block Tiptap/Monaco/Excalidraw editing, explicit Shift+Enter save/advance, images, video links, linked problems, and dashboard quick-write. Focused Python blocks reuse language intelligence and can run locally." "React, Tiptap, Markdown"
                notesUi = component "Connected notes workspace" "Block notes, folders, tags, content search, wiki-link suggestions, Markdown live preview, backlinks, and local/global knowledge graphs across notes, journals, solutions, and problems." "React, Tiptap, React Flow, D3 Force"
                recorder = component "Attempt recorder and replay" "Captures screen/microphone for coding replay and bounded microphone-only behavioral answers. Reuses microphone tests, gain, keyboard filters, file storage, and byte-range replay." "MediaRecorder, browser media APIs"
                insightsUi = component "Attempt insights UI" "Explicit generation, disclosure, saved-scene PNG preparation, job polling, and versioned feedback with saved-code/sketch references. Recording-independent." "React, Excalidraw exportToBlob"
                runtimeBridge = component "Python execution bridge" "Starts browser workers, sends run/debug commands, displays output and stack frames, and terminates runaway execution." "Web Worker API"
                preferences = component "Browser preferences" "Remembers Auto suggestions, editor size, and panel settings in localStorage, and the selected problem list in a cookie." "Web Storage, cookies"
                tutorUi = component "Optional visualization dialog" "Builds a Python Tutor URL from code and an invocation; opens an iframe only when requested." "React, iframe"
                recallUi = component "Cards and Anki transfer" "Dedicated deck overview, source-linked rich Basic/reversed/Cloze cards, FSRS review with keyboard controls and Undo, card search, native APKG media transfer, and CSV/TSV." "React, Markdown, KaTeX"
                settingsUi = component "Settings and data management" "Study settings, portable ZIP backup/legacy JSON restore, and database backup/restore controls." "React"
            }

            server = container "Next.js application server" "One Node.js application serving pages, Server Actions, HTTP routes, and local worker/static assets. Executes study rules and persistence operations; user Python runs in the browser." "Next.js 16 App Router, Node.js, TypeScript" {
                gate = component "Request and login gate" "proxy.ts checks the optional APP_PASSCODE cookie; a constant desktop host-identity endpoint and login page are public; streaming backup import bypasses proxy buffering and checks the same cookie in its route handler. Login/logout Server Actions set or clear it; the reminder endpoint can additionally check CRON_SECRET." "Next.js proxy, cookies"
                pages = component "Server-rendered pages" "Loads dashboard, problems, solve/design workspaces, review sessions, journal, analytics, and settings data." "React Server Components"
                actions = component "Study and journal actions" "Validates mutations, logs attempts transactionally, updates progress, saves drafts/boards/notes/journal, and revalidates affected pages." "Next.js Server Actions"
                api = component "HTTP route handlers" "Queue/calendar JSON, recording upload and byte-range replay, journal assets, export, backup download, and reminder trigger." "Next.js Route Handlers"
                rules = component "Study rules and rollups" "Outcome ladders or SM-2 scheduling for problems; independent ts-fsrs recall-card scheduling; date/timezone handling, topic completion, streaks, calendar, and analytics calculations." "Pure TypeScript functions"
                persistence = component "Data access and transactions" "Drizzle queries, mutations, and transactions over canonical problem IDs. Membership joins scope lists without duplicating progress. Notes, journals, solutions, and problems share a derived document catalog and reference graph." "Drizzle ORM, postgres-js"
                ankiEngine = component "Native Anki package adapter" "Invokes the pinned official Anki Python backend in temporary collections for native APKG import/export. Stages previews and commits media/card changes transactionally; does not access AnkiWeb or installed profiles." "Node.js child process, Python anki"
                content = component "Problem content adapter" "Fetches LeetCode statements and starter snippets, sanitizes HTML, and caches them in PostgreSQL." "GraphQL over HTTPS, sanitize-html"
                recordingFiles = component "Recording file service" "Streams bounded uploads to disk, resolves recording paths, serves replay files, and removes discarded recordings." "Node.js filesystem and streams"
                dataManagement = component "Backup and import/export" "Streams ZIP backups with metadata and binary PDFs; validates inventory, lengths and CRC32 before transactional restore. Supports older JSON backups and PostgreSQL dumps with local dump retention." "TypeScript, zip.js, Node streams, docker exec, pg_dump/pg_restore"
                reminders = component "Reminder orchestrator" "Reads due/new counts and streaks, checks reminder_log for the study date, builds an email, sends via Resend, and records successful sends." "TypeScript, HTTPS"
                staticAssets = component "Static asset delivery" "Serves local Monaco/Pyright workers, debugger driver, Pyodide worker entry scripts, and design reference images from public/." "Next.js static files"
                insightsApi = component "Attempt insights endpoints" "Gated enqueue/status/cancel/delete endpoints. Validates saved-attempt fingerprints and bounded PNG artifacts, freezes inputs, deduplicates requests, and returns saved reviews. No provider call in the page request." "Next.js Route Handlers, TypeScript"
            }

            desktop = container "Optional desktop workspace" "Source-based launcher hosts the existing local Next.js application beside an independent browser pane. Desktop does not create a new study database or migrate saved data." "Electron, Chromium, Node.js" "Optional" {
                desktopShell = component "Native view coordinator" "Bundled local controls expose narrow sender-validated IPC for tabs, navigation, split bounds and native dialogs. App and remote renderers have no preload or Node integration. Display capture is allowed only for the local app main frame; Electron 45 display-capture permission is distinct from microphone/camera media." "BrowserWindow, WebContentsView"
                desktopApp = component "Application view" "Loads the existing loopback app, preserving server routes, workers, assets and storage. Uses its own persistent Electron session." "Sandboxed Chromium"
                desktopBrowser = component "External browser pane" "Isolated tabs, persistent website sign-ins, HTTP(S)-only navigation, native login popups and an open-in-default-browser fallback. ChatGPT login compatibility must be verified with the actual account." "Sandboxed Chromium"
            }
            desktopProfile = container "Desktop browser profile" "Local Chromium cookies, cache and site storage, plus pane visibility and width. Separate from installed Chrome; not part of app backups." "OS application-data directory" "FileStore,Optional"

            dailyJournalWorker = container "Daily journal worker" "Separate supervised Node.js process. Checks the configured local date every minute, reuses an existing journal for the day and creates a blank entry when needed. Preserves Trash and authored content; no missed-day backfill." "Node.js, TypeScript, PostgreSQL advisory locks" "Worker" {
                properties {
                    "Source" "scripts/daily-journal-worker.ts; lib/daily-journal.ts"
                    "Supervisor" "scripts/run-app.mjs starts this alongside Next.js and the AI worker."
                }
            }

            insightsWorker = container "AI insights worker" "Separately started Node.js process from the same repository. Claims durable PostgreSQL jobs, calls Gemini outside transactions, and persists validated results. Survives browser navigation; requires a running worker host." "Node.js, TypeScript" "Worker" {
                properties {
                    "Source" "lib/ai-insights/; scripts/ai-insights-worker.ts; see ai-solution-insights.md."
                    "Configuration" "GEMINI_API_KEY is server/worker-only; GEMINI_INSIGHTS_MODEL selects an image/structured-output-capable model."
                }
                insightRunner = component "Review job runner" "Claims with SKIP LOCKED, leases/heartbeats, no automatic provider retries, cancellation checks, and claim-token guarded completion. Reads frozen inputs, not live drafts." "TypeScript, Drizzle ORM, postgres-js"
                insightContract = component "Review rubric and validation" "Application-owned versioned request/result schema; validates evidence against saved code lines and sketch IDs. Model assessment stays distinct from executed-test evidence." "TypeScript, JSON Schema"
                geminiAdapter = component "Gemini adapter" "Server-only SDK integration sends bounded image/text inputs, requests structured output, and maps timeouts, safe errors, and provider usage." "Google GenAI SDK (@google/genai), HTTPS"
            }

            execution = container "Browser Python execution workers" "Pyodide execution for solve Run/Debug and journal code blocks. Workers report output, locals, stack frames, and pauses; the replay debugger restarts deterministically to reach the next step." "Web Workers, Pyodide, CPython/WASM" "Worker" {
                properties {
                    "Source" "public/python-debug-worker.js; public/python-debug-driver.py; public/pyodide-worker.js; lib/python-debug.ts; lib/python-runner.ts"
                    "Deployment" "Worker entry scripts ship with the Next.js app; Pyodide runtime loads from jsDelivr."
                }
            }
            language = container "Browser Python language worker" "Pyright analyzes a virtual document and bundled type stubs for completions, diagnostics, signatures, definitions, references, and rename. It does not execute user code." "Web Worker, Pyright" "Worker" {
                properties {
                    "Source" "lib/python-language-client.ts; lib/python-language-source.ts; scripts/prepare-python-language.mjs"
                    "Deployment" "Packaged monaco-pyright-lsp worker copied into public/python-language/ at installation/build time."
                }
            }
            database = container "Study database" "Topics, canonical problems, list memberships, per-problem progress, attempts, code drafts, cached statements, boards, journal entries/assets, recording metadata, settings, and reminder log. Legacy recording bytes remain supported." "PostgreSQL 16" "Database" {
                properties {
                    "Schema" "lib/db/schema.ts"
                    "Migrations" "drizzle/"
                    "Progress identity" "progress.problem_id is the primary key; lists share the same problem and progress rows."
                    "Behavioral preparation" "behavioral_stories registers normal Notes documents; behavioral_questions and behavioral_story_questions connect prompts and stories; behavioral_attempts preserves question, story snapshots, recording metadata, and manual self-reviews."
                    "Active recall" "recall_cards stores source-linked Markdown/plain cards, independent reversed/cloze variants, decks/tags, text-import identities, FSRS state, due times, and optimistic versions; image bytes reuse journal_assets; recall_reviews stores idempotent ratings and before/after schedules. Portable backups include both."
                    "Study organization" "study_resources includes topic roots and material topic_id/order/completion; study_units reuses block notes and drafts for the shared topic notebook; source chapters retain progress, annotations, and earlier-note recovery. Materials retain stable IDs when moved."
                    "AI insights storage" "attempt_insights and attempt_insight_artifacts: durable jobs, frozen input snapshots, bounded PNG bytes, review versions/results, and usage. No credentials."
                }
            }
            studyFiles = container "Study PDF files" "Original uploaded PDFs stored outside PostgreSQL. Default media/study; configurable with STUDY_PDF_DIR. Included as binary files in portable ZIP backups." "Local filesystem" "FileStore"
            recordings = container "Recording files" "Current attempt replay videos/audio stored outside PostgreSQL. Default directory is media/attempt-recordings; configurable with ATTEMPT_RECORDING_DIR." "Local filesystem" "FileStore"
            backups = container "Database dump files" "PostgreSQL custom-format dumps in backups/ by default; configurable location and retention. Recording files require a separate copy." "Local filesystem" "FileStore"
            cli = container "Maintenance commands" "Seeding and migrations, backup/restore, reset/simulation, and manual or host-scheduled reminders. Separate CLI processes reuse application modules rather than calling a separate backend service." "Node.js, tsx, Drizzle Kit, Docker CLI" {
                properties {
                    "Source" "seed/seed.ts; scripts/; drizzle.config.ts; package.json scripts"
                    "Catalog" "seed/problems.json; seed/problem-lists.json; seed/roadmap.json"
                }
            }
        }

        learner -> browser "Studies, solves problems, and reviews progress" "Browser UI"
        learner -> desktop "Optionally studies with an adjacent browser pane" "Desktop UI"
        learner -> desktopShell "Uses trusted desktop controls" "Native desktop UI"
        desktopShell -> desktopProfile "Stores pane preferences; Chromium persists separate website sessions" "Filesystem / Chromium storage"
        desktopShell -> desktopApp "Positions the application view; mediates media and download dialogs" "Electron main-process API"
        desktopShell -> desktopBrowser "Coordinates browser tabs and bounds" "Electron main-process API"
        desktopApp -> server "Loads the same existing application and assets" "Loopback HTTP(S)"
        desktopApp -> execution "Executes learner Python in app-renderer Web Workers" "Worker messages"
        desktopApp -> language "Performs editor analysis in an app-renderer Web Worker" "LSP / worker messages"
        dailyJournalWorker -> database "Reads timezone; serializes daily creation; publishes reference-index changes" "SQL transactions"
        desktopBrowser -> websites "Browses user-selected websites" "HTTPS"
        desktop -> desktopProfile "Persists separate app/site sessions and pane preferences" "Filesystem I/O"
        maintainer -> browser "Manages settings and data" "Browser UI"
        maintainer -> cli "Runs maintenance and manual reminders" "Shell"
        cron -> server "Calls the optional reminder endpoint, subject to configured request gates" "HTTP(S)"
        cron -> cli "Can invoke reminders through a host scheduler instead of HTTP" "Shell"

        // Shared source does not imply remote calls: the CLI directly accesses its dependencies.
        cli -> database "Seeds/migrates data, runs study utilities, reads reminders, or dumps/restores the database" "SQL; Docker CLI for dump/restore"
        cli -> backups "Creates, retains, or reads database dumps" "Filesystem I/O"
        cli -> email "Sends optional reminder emails" "HTTPS"

        recallUi -> actions "Loads decks/cards, grades and undoes ratings" "Server Actions over HTTP(S)"
        recallUi -> api "Previews and confirms native package transfer" "HTTP(S), multipart and JSON"
        api -> ankiEngine "Processes native deck packages" "In-process TypeScript; bounded Python child process"
        ankiEngine -> persistence "Commits confirmed cards and image bytes" "In-process transactions"
        studyUi -> preferences "Reads and updates the selected list" "Browser APIs"
        editor -> preferences "Remembers Auto suggestions and editor preferences" "Browser APIs"
        studyUi -> pages "Loads list-scoped roadmap and study data" "HTTP(S), RSC"
        studyUi -> api "Requests calendar and queue data" "HTTP(S), JSON"
        studyUi -> actions "Logs and rates attempts" "Server Actions over HTTP(S)"
        behavioralUi -> notesUi "Reuses story documents, autosave, wiki links, tags, and Trash" "In-process UI callbacks"
        behavioralUi -> recorder "Reuses microphone processing, bounded capture, and replay" "In-process UI callbacks"
        behavioralUi -> actions "Links stories/questions and saves manual self-reviews" "Server Actions over HTTP(S)"
        behavioralUi -> api "Saves audio and replays byte ranges" "HTTP(S), multipart and audio"
        solveUi -> actions "Saves attempt outcomes and snapshots; requests cached problem content" "Server Actions over HTTP(S)"
        solveUi -> editor "Coordinates drafts, timers, and debug controls" "In-process UI callbacks"
        solveUi -> drawing "Edits or snapshots a problem board" "In-process UI callbacks"
        solveUi -> recorder "Starts/stops an attempt recording" "In-process UI callbacks"
        solveUi -> insightsUi "Opens optional feedback for a saved coding attempt" "In-process UI callbacks"
        insightsUi -> insightsApi "Submits saved-scene PNGs/fingerprint, polls status, and reads or cancels/deletes reviews" "HTTP(S), gated JSON/binary payloads"
        solveUi -> tutorUi "Opens optional code visualization" "In-process UI callbacks"
        editor -> actions "Autosaves drafts and loads attempt code" "Server Actions over HTTP(S)"
        editor -> languageBridge "Requests Python intelligence" "In-process calls"
        editor -> runtimeBridge "Runs, pauses, steps, or stops Python" "In-process calls"
        languageBridge -> language "Exchanges source, positions, and language-service results" "Worker messages / JSON-RPC (LSP)"
        runtimeBridge -> execution "Exchanges code, breakpoints, debug commands, and results" "Worker postMessage"
        drawing -> actions "Autosaves boards and loads attempt sketches" "Server Actions over HTTP(S)"
        notesUi -> actions "Creates and autosaves notes, folders, and metadata" "Server Actions over HTTP(S)"
        notesUi -> api "Loads the shared document catalog and image assets" "HTTP(S)"
        notesUi -> runtimeBridge "Runs Python note blocks" "In-process calls"
        journalUi -> actions "Saves entries, embeds assets, and links problems" "Server Actions over HTTP(S)"
        journalUi -> api "Retrieves stored journal images" "HTTP(S)"
        journalUi -> runtimeBridge "Runs a Python code block" "In-process calls"
        recorder -> api "Uploads recording drafts and streams/downloads replay" "HTTP(S), binary streams / Range"
        settingsUi -> actions "Updates settings and requests import, backup, or restore" "Server Actions over HTTP(S)"
        settingsUi -> api "Downloads ZIP backups/dump files and streams ZIP/legacy JSON restores" "HTTP(S)"
        tutorUi -> tutor "Sends selected source and invocation for optional visualization" "HTTPS iframe / URL fragment"
        solveUi -> leetcode "Opens the original problem when requested" "HTTPS navigation"
        solveUi -> neetcode "Opens linked explanations when requested" "HTTPS navigation"
        browser -> staticAssets "Downloads UI assets and local worker entry scripts" "HTTP(S)"
        execution -> staticAssets "Loads the debugger driver and worker scripts" "HTTP(S)"
        execution -> cdn "Downloads Pyodide runtime and standard library on first use" "HTTPS"

        gate -> pages "Allows page requests after optional passcode check" "In-process"
        gate -> actions "Allows Server Action requests after optional passcode check" "In-process"
        gate -> api "Allows API requests after optional passcode check" "In-process"
        gate -> insightsApi "Allows review requests under the existing optional passcode gate" "In-process"
        insightsApi -> persistence "Reads authoritative saved attempts; stores frozen inputs/jobs/artifacts and reads result history" "TypeScript / Drizzle transactions"
        insightRunner -> database "Claims jobs and leases; reads frozen input/artifact bytes; persists guarded status/results" "PostgreSQL protocol / SQL"
        insightRunner -> insightContract "Builds rubric input and validates structured output/evidence" "In-process, application contracts"
        insightRunner -> geminiAdapter "Requests bounded multimodal review with cancellation/timeout controls" "In-process, application contracts"
        geminiAdapter -> gemini "Sends saved problem, code/comments, sketch PNG/text, and elapsed time using a server-held key" "HTTPS / Gemini API"
        pages -> persistence "Loads settings, catalog, progress, attempts, boards, and journal data" "TypeScript / Drizzle"
        pages -> rules "Computes dates and study presentation" "In-process"
        actions -> rules "Derives next review dates and progress state from an outcome" "In-process"
        actions -> persistence "Commits attempts, progress, study content, and solution block documents" "TypeScript / Drizzle transactions"
        actions -> content "Refreshes cached problem statements and starter code" "In-process"
        actions -> dataManagement "Validates/applies import or initiates a database backup/restore" "In-process"
        api -> persistence "Reads/writes recording metadata, journal assets, and queue/calendar data" "TypeScript / Drizzle"
        api -> studyFiles "Stores uploaded PDFs and streams material byte ranges" "Filesystem I/O"
        api -> recordingFiles "Uploads or retrieves replay files" "In-process streams"
        api -> dataManagement "Streams ZIP exports/imports, accepts legacy JSON, or downloads a database dump" "In-process"
        api -> reminders "Runs an optional daily reminder" "In-process"
        persistence -> database "Reads and writes application state" "PostgreSQL protocol / SQL"
        persistence -> rules "Builds topic, calendar, streak, and analytics rollups" "In-process"
        persistence -> recordingFiles "Cleans up replaced recordings during import" "In-process"
        content -> leetcode "Fetches statement HTML and Python starter snippets" "HTTPS / GraphQL"
        content -> persistence "Reads/writes cached problem descriptions" "In-process"
        recordingFiles -> recordings "Writes, reads, and deletes replay files" "Filesystem I/O"
        dataManagement -> persistence "Reads exports or imports transactionally; AI backup extension remaps review attempt references and prevents imported pending work from running" "In-process"
        dataManagement -> database "Dumps/restores PostgreSQL through the local Docker CLI" "docker exec; pg_dump / pg_restore"
        dataManagement -> studyFiles "Includes or restores original PDFs in ZIP backups" "Filesystem I/O"
        dataManagement -> backups "Writes, lists, downloads, and retains database dumps" "Filesystem I/O"
        reminders -> persistence "Reads settings, study queues, streaks, and reminder deduplication state" "In-process"
        reminders -> email "Delivers the optional daily digest" "HTTPS / Resend API"
        email -> learner "Delivers study reminders" "Email"

        deploymentEnvironment "Local development" {
            deploymentNode "Developer workstation" "Documented local setup; no production hosting topology is assumed." "Linux/macOS/Windows host" {
                deploymentNode "Browser process" "Alternative UI host: the ordinary browser runs the same UI and browser workers." "Modern browser" {
                    containerInstance browser
                    containerInstance execution
                    containerInstance language
                }
                deploymentNode "Electron desktop processes" "Optional native shell and sandboxed app/browser renderers. Renderer UI is the same application served by the local Next.js process." "Electron, Chromium" {
                    containerInstance desktop
                    containerInstance execution
                    containerInstance language
                }
                deploymentNode "Node.js processes" "Next.js server, supervised AI insights/daily-journal workers, and separately invoked maintenance commands." "Node.js" {
                    containerInstance server
                    containerInstance insightsWorker
                    containerInstance dailyJournalWorker
                    containerInstance cli
                }
                deploymentNode "Local Docker database" "Documented PostgreSQL container leet-anki-db; host port 5433 maps to PostgreSQL." "Docker, PostgreSQL 16" {
                    containerInstance database
                }
                deploymentNode "Host data directories" "Original PDFs, replay files, database dumps and the separate Electron profile." "Filesystem" {
                    containerInstance studyFiles
                    containerInstance desktopProfile
                    containerInstance recordings
                    containerInstance backups
                }
            }
        }
    }

    views {
        systemContext app "C1-SystemContext" "LeetAnki users and external dependencies." {
            include *
            autoLayout lr
            default
        }
        container app "C2-Containers" "Execution boundaries and persistent stores; browser workers ship with the Next.js app." {
            include *
            autoLayout lr
        }
        component browser "C3-Browser" "Client-side study, editor, canvas, recording, journal, and worker orchestration." {
            include *
            autoLayout lr
        }
        component desktop "C3-Desktop" "Electron coordinator, isolated app view, external browser pane and their local/remote dependencies." {
            include *
            autoLayout lr
        }
        component server "C3-Server" "Responsibilities inside the single Next.js application server." {
            include *
            autoLayout lr
        }
        component insightsWorker "C3-AIInsights" "Background review responsibilities; SDK/provider details stay behind an adapter." {
            include *
            autoLayout lr
        }
        dynamic app "Runtime-Python" "Python assistance and execution stay in browser workers; drafts are saved separately." {
            browser -> server "Loads the workspace and self-hosted Monaco/Pyright worker assets"
            browser -> language "Requests completions or diagnostics for the virtual Python document"
            browser -> execution "Runs code or starts a replay-based debug session"
            execution -> cdn "Lazily loads the Pyodide runtime if not cached"
            browser -> server "Autosaves the visible Python draft through a Server Action"
            server -> database "Persists the draft under its canonical problem ID"
            autoLayout lr
        }
        dynamic server "Runtime-LogAttempt" "Logging a study attempt updates one shared progress record across problem lists." {
            browser -> actions "Submits outcome, duration, code/board snapshot, and optional recording ID"
            actions -> rules "Calculates the next review date, streak, and status"
            actions -> persistence "Starts the attempt/progress transaction and attaches the recording metadata"
            persistence -> database "Commits the attempt and updated per-problem progress"
            browser -> pages "Refreshes the selected list's dashboard and roadmap"
            pages -> persistence "Loads list memberships and shared progress"
            persistence -> database "Queries the same canonical problem/progress rows for either list"
            autoLayout lr
        }
        dynamic app "Runtime-AIInsights" "Explicit review of saved artifacts; no audio/transcription or automatic scheduling changes." {
            browser -> server "Learner explicitly submits a saved-attempt review with prepared sketch images"
            server -> database "Validates sources and atomically stores frozen inputs, artifacts, and a deduplicated queued job"
            insightsWorker -> database "Claims eligible work with a lease; reads the frozen review package"
            insightsWorker -> gemini "Sends text/image input and requests schema-conforming feedback over HTTPS"
            insightsWorker -> database "Validates evidence and saves result or safe failure using the current claim token"
            browser -> server "Polls status or opens saved review history"
            server -> database "Reads durable status and validated feedback"
            autoLayout lr
        }
        dynamic desktop "Runtime-Desktop" "Desktop startup reuses or starts the existing server; browser navigation has a separate network path." {
            learner -> desktopShell "Launches the desktop; its launcher reuses or starts the local supervisor"
            desktopShell -> desktopApp "Creates the sandboxed application view"
            desktopApp -> server "Loads the existing app over loopback HTTP(S)"
            desktopShell -> desktopBrowser "Creates a separate persistent browser session; opens Google"
            desktopBrowser -> websites "Navigates directly to user-selected websites over HTTPS"
            desktopShell -> desktopProfile "Retains browser sessions and pane preferences"
            autoLayout lr
        }
        deployment app "Local development" "Deployment-Local" "Local browser/Electron UI, Next.js and background workers, separate PostgreSQL, and persistent host files." {
            include *
            autoLayout lr
        }
        styles {
            element "Element" {
                color #ffffff
                fontSize 22
            }
            element "Person" {
                shape Person
                background #4338ca
            }
            element "Software System" {
                background #3730a3
            }
            element "Container" {
                background #1d4ed8
            }
            element "Component" {
                background #0369a1
            }
            element "External" {
                background #596579
            }
            element "Optional" {
                border Dashed
            }
            element "Worker" {
                background #0f766e
            }
            element "Database" {
                shape Cylinder
                background #6d28d9
            }
            element "FileStore" {
                shape Folder
                background #7c3aed
            }
            element "Deployment Node" {
                color #334155
                background #f1f5f9
            }
            relationship "Relationship" {
                color #64748b
                routing Orthogonal
                fontSize 18
            }
        }
    }
}
