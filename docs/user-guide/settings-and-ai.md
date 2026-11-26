Open [Settings](/settings) to adjust study preferences, inspect AI status, manage backups, and view desktop information. On a small screen, Settings is in the More menu.

## Study preferences

[Settings → Study](/settings#study) contains your timezone, daily new-problem target, review cap, and supported problem-scheduling preferences.

Choose a timezone that matches your routine. Daily targets shape the plan; they do not log attempts or complete work for you.

Problem scheduling preferences are separate from recall-card ratings. Changing the daily plan does not make cards and problems the same review system.

## Optional AI insights

[Settings → AI insights](/settings#ai-insights) shows whether the Gemini connection is configured, whether the review worker is online, and your request usage.

AI insights review supported saved code, comments, and sketches when you explicitly request feedback. They are not required for practice, Study, notes, or recall cards.

Use **Generate insights** in the relevant attempt/review workflow when you want that saved work reviewed. Inspect the result and compare it with the problem and your reasoning.

The configured connection is managed by the app/server setup. The status page is not a website sign-in to ChatGPT or Claude. Signing into those sites in the browser does not configure the Gemini API connection.

## Queues and limits

Requests can remain queued while the review worker is offline. Restart the app or check the server worker, then refresh the status page.

The app displays its configured daily allowance and remaining requests. A quota or connection error does not remove feedback that was already saved. Avoid repeatedly creating the same request while a queued review is still pending.

AI feedback is guidance on the supplied work. A code/sketch review does not evaluate an unprovided spoken explanation or prove that a solution will pass every judge case.

## Desktop information

[Settings → Desktop app](/settings#desktop) provides desktop-related status and update information. The desktop shell also has **Updates** controls and diagnostics.

On Windows, **Update available** opens the update details. Choose **Download update** and then **Restart and install** when your work is saved.

A page reload refreshes the web interface; a full desktop restart also reloads the native browser/terminal integration and selected desktop build. Use a restart when an update specifically asks you to close and reopen LeetAnki.

For saved data and backups, continue with [Backups, data & recovery](/docs/backups-and-recovery).
