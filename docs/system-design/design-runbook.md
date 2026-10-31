# System design runbook

The System Design workspace's left Framework tab adapts the supplied **System Design Runbook.html** into React components. It stays beside the existing Excalidraw board and review pane. It uses local application fonts and theme tokens, without remote fonts or an embedded HTML application.

## Run

Nine color-coded phases: Requirements, Core entities, API design, optional Data flow, High-level design, Scale gate, Deep dives, Reliability sweep, and Wrap-up. The default budgets total 40 minutes. Selecting a phase pauses its timer; Start/Resume, Pause, and Complete & next use the existing workspace state and session timer. Data flow can be left uncompleted for simple request/response systems by selecting the next phase. Its allocated budget is not automatically redistributed.

Each phase includes the runbook's goal, spoken prompt, output checklist, questions, pitfalls, and related references. Requirements includes a non-functional sweep; Deep dives includes a repeatable decision loop and requirement-driven dive menu. The header retains controls while the phase list scrolls, and existing left-pane text scaling applies. The budget strip shows allocations; the progress bar shows elapsed time relative to the session target.

Checklist and phase timing state remain session-local, as before. Current timer totals, phase completion count and rubric are included when logging an attempt; this change does not add draft persistence for runbook checkboxes.

## Playbook and scale gate

The static phase/reference content in `lib/design-runbook.json` is adapted from the user-supplied file. Reference HTML was sanitized at extraction and checked into the repository; no user HTML is rendered dynamically. Playbook cards include the original source links and open inline. Hardware numbers in reference cards are illustrative, not workload guarantees.

The scale calculator uses explicit DAU, reads/user, read/write ratio, peak multiplier, record bytes, retention, hot-set percentage, cache hit rate, and app-server throughput. It derives average/peak traffic, records, retained payload bytes, hot-set size, database reads after cache, and an estimated server count. Inputs accept decimal k/M/B suffixes, reject invalid ranges and nonfinite results, and include example presets. Index, replication, backup and other overhead must be budgeted separately. Calculator edits are local to the mounted framework; they do not modify the canvas or saved attempts automatically.

## Attempt compatibility

New design reviews include `frameworkVersion: 2` and nine phase times. Existing JSON reviews without a version retain the seven-phase contract and seven-phase history denominator. Database schema and old backups need no migration. Rubric dimensions and scoring are unchanged. Attempt validation and backup import accept both versions; unsupported versions are rejected.

## Verification

Unit tests cover capacity arithmetic, suffix parsing, invalid input and legacy/new review validation. The isolated desktop check uses a disposable database/profile, exercises phase timing, checklist retention while switching tabs, Playbook, Scale gate, and completion of all nine phases. It does not change the user's problems or attempts.
