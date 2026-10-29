# Desktop health checks

## Purpose and user flow

**Settings → Desktop app → Health check** shows PostgreSQL reachability, AI-review and daily-journal worker status, configured recording/PDF storage, and running versus selected production build. The report loads when the Desktop section opens. **Check again** refreshes it; there is no continual browser polling. Each report includes its check time and workers' last successful check times.

**Open desktop diagnostics & logs** opens the native desktop tools on the Health tab. The native shell's **Updates** button also provides a Health tab. This remains reachable when the web Settings page cannot render because PostgreSQL is down. If the local server itself is unavailable, native diagnostics show an explicit server error and keep the log action accessible. App passcode protection still applies; sign in to the workspace before checking protected diagnostics.

The native **Open diagnostic log** button opens the launcher's existing local log in the OS's associated application. GUI launches capture web-server and worker output there. Terminal launches without a log file show the log button as unavailable. The button accepts no caller-supplied file path.

## Read-only checks

`GET /api/desktop/diagnostics` is a dynamic, no-store Node route behind normal app-access protection. It is separate from the intentionally public `/api/desktop/health` host-identification marker.

- **Database:** a dedicated, short-lived PostgreSQL connection performs `select 1`, with connection/query timeouts and a three-second overall deadline. It closes afterwards and reports a generic error without exposing credentials or raw database errors.
- **Workers:** read the current app supervisor's telemetry file. A fresh heartbeat distinguishes ready/working, starting, disabled, failed, stopped and stale states. Disabled AI processing is shown as attention, not a crashed worker. A successful queue check does not prove a Gemini request or API key would succeed.
- **Storage:** inspect the real `ATTEMPT_RECORDING_DIR` and `STUDY_PDF_DIR` locations (or their existing default helpers). `statfs` reports available bytes; permission checks inspect write/traverse access. If a destination does not yet exist, inspect its nearest existing ancestor without creating anything. Below 2 GiB is low-space attention; below 512 MiB is a problem. Shared folders may correctly show identical disk figures. Permissions/free space are checks, not a guarantee against a later full disk or other write failure.
- **Build:** compare the server's running release identifier against the selected local manifest. A different selection asks the user to reopen the app. Development servers are explicitly identified.

No check submits an AI review, calls Gemini, changes schedules, inserts journals, or writes a test recording/PDF. Worker processes continue their existing authorized responsibilities independently.

## Supervisor telemetry

`run-app.mjs` creates a private per-instance file in `.desktop-runtime/host-*/status.json` and passes its path only to that instance's Next.js server. This separates concurrent development/production hosts. The directory is gitignored; new files use mode 0600. The supervisor writes complete snapshots through atomic rename and removes its directory on normal exit.

Workers report controlled states through their existing supervised child process's IPC channel. A ten-second pulse shows that the worker event loop is responsive; completed work records a success time. The supervisor also records child exit/error events and publishes a five-second host pulse. No exception text, secrets or job content is persisted in telemetry. Failure to initialize telemetry does not stop the app; diagnostics then say status is unknown.

A supervisor snapshot older than 20 seconds is unknown, and a running worker heartbeat older than 35 seconds is a problem. The journal's successful operation occurs once per minute; its heartbeat continues between operations. The AI worker's periodic queue checks keep its status fresh while a separate pulse can continue during longer work. A standalone worker without supervisor IPC is not misrepresented as healthy; reopen via the normal launcher to obtain telemetry.

## Native boundary and logs

The app and external browser still receive no maintenance preload. The exact `leetanki-desktop://health` link from the local app only opens the bundled native tools. Detailed diagnostics use a guarded IPC call from that file's top frame and the app's authenticated Electron session to fetch the protected endpoint. External pages cannot use the bridge. Build progress does not repeatedly trigger health probes.

The launcher supplies a fixed diagnostic-log path to Electron. Its existing location is `$XDG_STATE_HOME/leetanki/desktop.log`, defaulting to `~/.local/state/leetanki/desktop.log`; one previous launch log is retained. Logs are private local diagnostics and are not uploaded by health checks.

## Verification

Tests cover access protection, worker freshness/state interpretation, telemetry sanitization and cleanup, missing storage folders without creation, inaccessible destinations, credential-free database errors and build comparison. Native smoke checks verify the live database, both supervised workers, actual disk readings, selected build comparison, the real GUI launcher log, rendering all six native health rows, and continued renderer isolation. The normal production build, typecheck and lint also pass.
