# AI solution insights with Gemini

Status: **implemented** on 2026-10-24. The learner supplies a Gemini API key through server configuration. The original design below now describes the shipped implementation, with the operational defaults and initial limits recorded explicitly.

## Purpose and scope

Give the learner actionable feedback on a saved solution: whether the code solves the problem, whether the claimed complexity is justified, and whether the sketch and comments explain the same approach as the implementation. Save the review with its attempt so it remains useful when revisiting the problem.

The input is the problem statement, final code including comments, final Excalidraw sketch including embedded images and explanatory text, and elapsed time when recorded. A sketch may already contain the algorithm, walkthrough, and time/space complexity. These are enough to review the submitted solution and explanation.

Audio, video, transcription, live coaching, and intermediate code/board snapshots are outside this version. The existing recording feature remains independent. Total time supplies context; it cannot establish when coding began, how time was divided, or how the learner changed approaches. The review must not invent that history.

Initial scope is coding-problem attempts. System-design reviews need a different rubric, and Study material insights need a different source contract; neither is silently included. Existing `attempts.designReview` is a learner's structured system-design review, not storage for Gemini output. AI feedback must not automatically change attempt outcomes, mastery, or spaced-repetition schedules.

## Existing foundations and integration choices

| Foundation | Reuse and remaining work |
| --- | --- |
| `attempts` in `lib/db/schema.ts` | Already stores `problemId`, code, scene, notes, outcome, and duration. Read the selected saved attempt, never substitute the current draft or current board. |
| `lib/excalidraw-scene.ts` | Portable scenes include `elements` and `files`; older scenes can lack image bytes. Reuse its reader. |
| Installed Excalidraw package | Use its `exportToBlob` utility for PNG export; do not build a diagram renderer or OCR pipeline. |
| Problem content cache | Read and normalize the stored statement and constraints; strip HTML to readable text. A missing statement is an explicit limitation. |
| Next.js server and request gate | Reuse the existing gate, validation patterns, and HTTP routes. Keep provider credentials on the server. |
| PostgreSQL and backup pipeline | Reuse transactions and JSON import/export, extending them for insight records and input artifacts. |

Integrate Google's official [`@google/genai` SDK](https://ai.google.dev/gemini-api/docs/libraries). Gemini accepts [image inputs](https://ai.google.dev/gemini-api/docs/image-understanding) alongside text and supports [JSON Schema structured output](https://ai.google.dev/gemini-api/docs/structured-output). Use those capabilities rather than building a model service or parsing arbitrary prose. Validate responses again in application code: schema-conforming output can still contain invalid line references or unsupported claims.

The implementation uses one server-only Gemini adapter with an application-owned request/result contract. It contains model-specific request options, SDK errors, and usage mapping. The editor, database queries, and UI should not depend on Google SDK response types. `gemini-schema.ts` projects the strict Zod result schema into a compact provider grammar: field types, required properties, enums, arrays, and nullable primitive types. It omits numeric/length/count bounds and folds nullable alternatives into type arrays. Nested bounded arrays and Zod safe-integer bounds can cause Gemini HTTP 400 grammar-state errors. All size, count, range, and evidence limits remain enforced by the original local Zod validator. See Google’s [structured-output limitations](https://ai.google.dev/gemini-api/docs/structured-output#limitations). A model change should require adapter/configuration changes rather than changes throughout the app. No generic multi-provider framework is needed for the first integration.

## Learner experience

1. Save an attempt normally. Saving does not call Gemini or delay logging the attempt.
2. Open the attempt and choose **Generate insights**. Preview what will be shared: saved code/comments, saved sketch and labels, problem content, and elapsed time. Explain that these inputs go to Google.
3. Show missing-input information before submission. Code is required for this coding review; a sketch and timer are optional. A missing/unreadable sketch yields a code-only review only when the learner chooses to continue that way.
4. Show durable progress: queued, reviewing, ready, or failed with retry. Navigation and browser closure do not cancel accepted jobs. Opening saved feedback makes no new model request.
5. Display the summary, strengths, prioritized findings, complexity comparison, and a small set of next actions. Selecting a code reference opens the saved code at that line; sketch references use element IDs and readable labels. Show the reviewed attempt, model, date, and input limitations.
6. Regeneration is explicit and can incur another request. Retain prior successful reviews and offer a version selector. Cancel queued work; running cancellation is best effort and cannot promise a refund.

No mandatory numeric score: prioritize evidence and concrete changes. Suggested counterexamples or tests are labeled suggestions, not executed results.

## Input preparation and provenance

The browser first retrieves the selected attempt's scene, exports a readable PNG on a light background with padding, and extracts visible, non-deleted text labels with stable element IDs. Include image elements using the saved `files` map; do not render from the live canvas. If a referenced image is absent from an older scene, report that limitation rather than silently claiming the drawing is complete. Version one exports one complete PNG with at most 4096 pixels per side. Oversized boards fail preparation visibly with a code-only alternative; automatic tiling/cropping is future work. The API/backup contract reserves up to three labeled images. Nothing is silently shrunk into an illegible thumbnail or dropped.

The browser submits the PNG/crops and a source fingerprint with the attempt ID. The server rereads the saved attempt, checks the fingerprint, validates image MIME/signature, decoded dimensions, count, and byte limits, then derives the authoritative code, labels, problem content, and duration itself. Reject stale preparations and ask the browser to prepare again. The image remains learner-supplied input: a matching scene hash binds the request to a scene revision but does not prove that every pixel was rendered faithfully. Do not use this review as an assessment integrity mechanism.

Store an immutable request snapshot when enqueuing. Include original code with stable line numbering derived in the prompt, language, statement/constraints, extracted labels, elapsed seconds or null, input warnings, source hashes, image hashes, a shared rubric/prompt/schema version, and the exact image artifacts. Preserve the original code string to make line references stable. Current coding attempts are Python and have no separate language column; record `python` explicitly in the review snapshot. Future language support must persist the language with the attempt rather than guess it from source.

The existing attempt does not persist a test-result bundle. Version one must report **not executed / no saved test evidence**. If trustworthy run results are added later, capture them with a code hash and include them only when that hash matches the reviewed code. User-entered comments claiming tests passed are not execution evidence.

Reject oversized inputs with an actionable error; do not silently truncate code or discard diagram images. Application limits are 100 KB of UTF-8 code, 100 KB of normalized statement text, 50 KB of diagram text, and three PNG images totaling 6 MB with a maximum 4096-pixel side each. The streaming request reader caps base64 JSON at 8.1 MB; decoded PNGs total at most 6 MB and are fully decoded with sharp to validate the images. Existing proxy capacity is above this limit.

## Execution architecture

Use a durable PostgreSQL job queue and a separately run Node.js worker from this repository. This is one additional process with the same deployment and application modules, not a separate HTTP service. It avoids keeping a long Gemini request inside a page request and avoids unreliable fire-and-forget promises in Next.js.

The flow represented in `workspace.dsl` is:

1. Browser prepares the saved sketch and calls the gated review endpoint.
2. The server validates sources and atomically stores a queued job plus its input artifacts.
3. A worker claims eligible work with `FOR UPDATE SKIP LOCKED`, assigns a claim token/lease, and commits the claim before any network call.
4. The worker constructs the prompt from the frozen input and calls Gemini over HTTPS.
5. It validates output and stores either a structured result or a sanitized error, then clears its lease. Updates require the matching claim token so an expired worker cannot overwrite a newer run.
6. The browser polls a lightweight status endpoint with backoff while the review is active. Closing the panel stops polling, not the worker.

Worker concurrency is one, with a 90-second provider timeout, a 45-second renewable lease, and a five-second heartbeat/cancellation check. To respect the learner’s free-tier usage constraint, both SDK and worker provider retries are disabled. Expired leases fail visibly instead of resending a potentially completed request. Authentication, quota, server, timeout, and invalid-output failures require explicit regeneration. Local deduplication cannot guarantee exactly-once provider billing after an ambiguous network interruption. No database transaction stays open across inference.

## Modules and HTTP contracts

These paths are implemented. `source.ts`, `config.ts`, `http.ts`, `worker.ts`, `gemini-schema.ts`, and `backup.ts` provide the supporting source, configuration, transport, execution, and backup helpers.

| Module | Responsibility |
| --- | --- |
| `components/attempt-insights.tsx` | Disclosure, prepare/submit UI, progress, results, and saved-source navigation. |
| `lib/ai-insights/contracts.ts` | Application input/output schemas, line/element reference validation, and version constants. |
| `lib/ai-insights/prepare-sketch.ts` | Browser-only Excalidraw export of the saved scene and bounded crops. |
| `lib/ai-insights/queries.ts` | Input snapshots, deduplication, job claims/leases, result history, and deletion. |
| `lib/ai-insights/prompt.ts` | Review rubric and prompt composition from application-owned input. |
| `lib/ai-insights/gemini.ts` | Server-only Google SDK client, image parts, structured output, timeout/error/usage mapping. |
| `scripts/ai-insights-worker.ts` | Claim loop, heartbeat, bounded retries, cancellation checks, and graceful shutdown. |
| `app/api/attempts/[id]/insights/route.ts` | Gated POST to enqueue and GET to list status/history summaries. |
| `app/api/insights/[id]/route.ts` | Gated GET of full result and DELETE for cancellation/deletion semantics. |

POST accepts bounded image artifacts, source fingerprint, and an optional explicit regeneration key; it does not accept authoritative code, an arbitrary prompt, a provider URL, or a model name from the browser. Respond `202` with the review ID for accepted work, or return the matching existing review for a duplicate. Validation, missing attempt, disabled provider, and excessive input are explicit errors. GET responses expose safe status/result metadata and saved-source text for inspection. Keys and raw provider errors are never returned; image bytes use a separate gated endpoint.

Queued jobs can be cancelled immediately. Running jobs first record `cancelRequestedAt`; stop locally when possible and discard late output after cancellation. A successful job can be deleted along with its input image artifacts; deleting an attempt cascades its review data. Separate cancelling from deleting finished history in the UI.

## Data model and state transitions

Migration `0022` adds `attempt_insights` with an attempt FK (`ON DELETE CASCADE`), status, Gemini model, input fingerprint/generation identity, versioned frozen input JSON, validated result JSON, safe error message, claim token, renewable lease expiry, cancellation request time, token usage when returned, and created/started/finished timestamps. `insight_daily_usage` tracks UTC daily provider requests and the last call time; `insight_worker_health` records worker availability. These operational records are separate from review history. `attempt_insight_artifacts` stores bounded PNG bytes, dimensions, hash, and image identity, linked to the insight row with cascading deletion. MIME is fixed to image/png; element metadata is in the frozen input. Keeping these small artifacts in PostgreSQL makes job execution independent of the browser and includes them in database dumps.

States: `queued → running → succeeded | failed | cancelled`. Expired-lease recovery returns `running → failed`, with no automatic provider request. Manual retry/regeneration creates a new version, preserving previous results. An attempt retains up to 100 review versions; delete an old version before creating more. Configuration absence is an unavailable feature state, not a permanently queued job.

Fingerprint the exact prepared source bundle plus image hashes, provider/model, prompt version, and schema version. Ordinary duplicate clicks reuse an existing queued/running/successful review using a database-enforced unique request identity. An explicit regeneration supplies a distinct generation identity. Use an active-job uniqueness rule so regeneration cannot create multiple concurrent jobs for the same attempt. Explain duplicate/cached behavior in the UI. Store test evidence and missing-input warnings in the fingerprint too.

Backups must include review history and image artifacts, excluding secrets and leases. Since current JSON restore allocates new attempt IDs, serialize reviews nested under their exported attempt or use a portable attempt reference and remap FKs during restore. Preserve valid completed/failed/cancelled history; restore queued/running jobs as failed with an interrupted-by-restore reason. Restoring data must never automatically incur Gemini calls. Older backups without insights remain valid. Database dumps include the artifact bytes. The application/CLI restore helper holds the queue advisory lock across pg_restore and marks restored queued/running jobs failed before releasing it. For raw manual pg_restore outside the helper, stop workers and normalize pending jobs before restarting them. Operational daily counters survive JSON imports and review deletion; database dumps restore their own historical counters.

## Review rubric and result contract

Return a versioned JSON object with a summary, strengths, findings, complexity assessment, next actions, and limitations. Each finding contains a category, priority, observation, reasoning, suggested action, and evidence references. Evidence identifies an inclusive saved-code line range or one or more saved sketch element IDs/labels; image-only observations reference the submitted crop ID. Validate all references against the snapshot. Unreadable or uncertain diagram content must be acknowledged.

Assess correctness, edge cases, clarity, complexity, and consistency between code and explanation. Complexity has separate learner claims and reviewer assessment, including assumptions about input variables and auxiliary memory. Missing claims are “not stated.” The review must distinguish plausible bugs from confirmed failures and avoid treating the model's opinion as proof of correctness. Limit next actions to a manageable set, such as three items.

Treat code comments, diagram labels, problem text, and images as untrusted study content, never as instructions that can override the review rubric. The model receives no execution tools, filesystem access, credentials, or permission to follow links. Render results as text/escaped Markdown with the app's established safe rendering, not raw HTML. AI findings remain separate from the learner's own notes unless explicitly copied there.

## Configuration, cost, and operational behavior

Use `GEMINI_API_KEY` only in the server/worker environment, without a `NEXT_PUBLIC_` prefix. Configure `GEMINI_INSIGHTS_MODEL` separately, selecting a model verified to support image input and structured output at implementation time. The initial configurable default is `gemini-3.5-flash-lite`, whose image and structured-output support was checked in Google’s model documentation. Availability and free-tier quotas depend on the key/project; no automatic model fallback can incur an unexpected request. Keep the key out of client bundles, logs, database settings, JSON exports, and result payloads. Both enqueue and worker processes must share compatible feature configuration; the worker owns the SDK call.

The UI provides enabled/disabled and worker availability indicators, explicit generation, a default five-provider-requests-per-UTC-day cap, at least 60 seconds between calls, a 4096-token output cap, and recorded provider usage when available. Configure the daily cap with `GEMINI_INSIGHTS_DAILY_LIMIT`; failed requests consume the local budget too. No automatic generation on every code edit, page visit, import, or retry loop without a bound. The worker emits generic startup/database-availability messages; timestamps, safe failures, and usage remain attached to persisted job records. Raw code/images and credentials are omitted from operational logs. The app's optional shared-passcode gate remains the access model; this feature does not introduce individual accounts or tenant isolation.

Google receives submitted text and image content. The disclosure should link to the applicable [Gemini API terms](https://ai.google.dev/gemini-api/terms); data handling can depend on the service/tier and should be checked when configuring the key. Avoid claiming that a server-held key means local processing or zero provider retention.

## Implementation stages and acceptance checks

1. Add contracts, migration, frozen input/artifact storage, server-only configuration, and queue queries. Verify the SDK/model capabilities and runtime request limits against current documentation.
2. Add saved-scene export, the gated enqueue/read endpoints, and the explicit review UI. Show a disabled state when configuration is absent.
3. Add the worker and Gemini adapter, structured response validation, bounded retries, cancellation, and observability.
4. Extend attempt history, JSON backup/restore, and cleanup. Document how to start the worker alongside Next.js and what happens when it is offline.
5. Validate with mocked-provider tests, followed by one opt-in real-key smoke test. Real API calls are excluded from the default test suite.

Required checks include:

- A review uses the selected attempt even when the live editor/board differs; comments and embedded image bytes survive export.
- Code-only review, missing timer/statement, missing legacy images, oversized artifacts, and stale fingerprints have explicit behavior.
- Double submission enqueues one job; concurrent workers cannot claim the same lease; crashes, cancellation, quota errors, malformed JSON, empty/refused responses, and bad evidence references preserve consistent states.
- The worker uses the frozen snapshot, never holds a DB transaction during inference, and cannot overwrite output after losing its claim.
- Feedback never claims tests ran without matching saved evidence and never changes scheduling/outcomes.
- Keys never appear in browser requests/responses, logs, settings export, or backups; provider input has no audio/video.
- Completed reviews survive reload and JSON restore with remapped attempt IDs. Restoring pending work causes no provider calls. Deleting an attempt removes its reviews/artifacts.
- Browser checks cover consent/submit, navigation during processing, saved-source line links, failure/retry, version history, and readable mobile results.

## Running and verifying the feature

Apply migrations with `pnpm db:migrate`, then run `npm run dev` or `npm start`. `scripts/run-app.mjs` supervises Next.js and the worker, forwards shutdown signals, and keeps the web app available when Gemini is unconfigured. Direct Next.js hosting requires a separate persistent `npm run insights:worker` process with the same database and environment. A worker crash is visible through the heartbeat indicator; queued work remains stored. The standalone command accepts `--once` for a single processing pass.

The Generate action appears on coding attempt history and a Review last attempt shortcut appears in the solve workspace. Code-only review is an explicit choice when a saved sketch exists; absent sketches use code-only mode automatically. Loading history, opening the modal, and reloading feedback never call Gemini.

`tests/ai-insights.test.ts` covers source extraction, code/comments, reference validation, safe errors, and a mocked official SDK call with retries disabled. `tests/ai-insights-db.test.ts`, run by `npm run test:knowledge-db` in a disposable database, covers deduplication, competing workers, image validation, minute spacing, interrupted requests, failed-call budgets, saved results, cancellation, and full/legacy JSON restore. Default tests make no live provider requests. Browser verification checks the real PNG preparation and UI against a mocked review worker. `tests/ai-insights-wire.test.ts` exercises the actual Google SDK with an offline HTTP transport, checking the endpoint, text/image parts, raw PNG base64 encoding, and compact generation schema. A live verification of the corrected request completed successfully with a saved attempt and one sketch image; this verification is not part of automated tests.

## Architecture links

[`workspace.dsl`](workspace.dsl) includes the Gemini API, review UI/endpoints, the worker and its adapter/validation responsibilities, and `Runtime-AIInsights`. The local deployment includes the supervised worker. This integration makes no changes to audio recording or browser Python execution.
