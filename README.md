# LeetAnki

A local study workspace for coding interviews. Solve problems, sketch system designs, take connected notes and annotate PDFs, with spaced repetition deciding what to review next.

Everything runs on your own computer, and your data stays in your own PostgreSQL database.

![Today: the topic roadmap, due reviews and practice calendar](docs/screenshots/today.png)

## What you can do

**Solve problems.** The problem, a drawing board and a Python editor sit side by side, with a debugger, a timer and optional screen recording. Log how it went and the next review is scheduled for you. NeetCode 150 and Blind 75 are included.

![Solve: problem description, drawing board and Python editor](docs/screenshots/solve.png)

**Connect your notes.** Write with text, runnable code, drawings, images and videos. Type `[[` to link notes, journal entries and solutions, then explore them as a graph.

![Notes: a note beside its graph of linked notes](docs/screenshots/notes.png)

**Study from any source.** Group PDFs, YouTube videos, courses and Google Docs into topics that share one notebook. Highlights and reading positions are saved.

![Study: topics with their materials and progress](docs/screenshots/study.png)

**Remember it.** Review flashcards with FSRS scheduling, and import or export Anki decks.

![Cards: a revealed answer with rating buttons](docs/screenshots/cards.png)

**See your progress.** Independent solves are counted separately from the ones that needed hints or the solution.

![Analytics: solved problems over time](docs/screenshots/analytics.png)

There is also a [system design workspace](docs/user-guide/system-design.md), [behavioral practice](docs/user-guide/behavioral.md), a [daily journal](docs/user-guide/journal.md), a [task board](docs/user-guide/board.md), [focus sessions](docs/user-guide/focus.md) and optional [AI feedback](docs/user-guide/settings-and-ai.md) on your solutions.

*Screenshots use demo data.*

## Install

The repository is private, so installing from source needs access to it.

### Linux desktop

You need Git, Node.js 24+, pnpm 10, and Docker with its daemon running. Docker is optional if `.env` already points to a PostgreSQL database.

```bash
git clone https://github.com/elvisrepo/leet-anki.git
cd leet-anki
./scripts/setup-linux.sh
```

Setup creates the database, adds the problem catalog, builds the app and puts **LeetAnki** in your application menu. For the browser version only, run `./scripts/setup-linux.sh --web`.

### Windows desktop

Run the `LeetAnki-Setup-<version>-x64.exe` supplied by the maintainer, then open **LeetAnki** from the Start menu. PostgreSQL is included. See [Windows installation and releases](docs/system-design/windows-desktop.md).

### Browser, from source

Create an empty PostgreSQL 16 database, copy `.env.example` to `.env`, and set `DATABASE_URL` to that database. Then run:

```bash
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm seed
pnpm dev --hostname 127.0.0.1
```

Open [localhost:3000](http://localhost:3000).

## Everyday use

| Task | How |
| --- | --- |
| Update the Linux desktop app after code changes | `pnpm db:migrate`, then `pnpm desktop:build`, then reopen LeetAnki |
| Go back to the previous desktop build | `pnpm desktop:rollback` |
| Back up everything, including PDFs and recordings | **Settings → Backups & data** |
| Back up only the database (Docker) | `pnpm backup` |
| Restore a database backup | `pnpm restore backups/<file>.dump --yes` |
| Enable Anki `.apkg` import and export | `npm run prepare:anki` (needs Python 3.10+) |

Copy backups to another drive or computer. By default they are saved beside the app.

## Settings in `.env`

Only `DATABASE_URL` is required. [`.env.example`](.env.example) lists every option, including:

| Variable | Purpose |
| --- | --- |
| `APP_PASSCODE` | Require a passcode to open the app |
| `APP_ALLOWED_HOSTS` | Host names to accept without a passcode, besides `localhost` and IP addresses |
| `GEMINI_API_KEY` | Turn on AI feedback |
| `RESEND_API_KEY`, `REMINDER_TO_EMAIL` | Send daily reminder emails |

## Privacy

There is no LeetAnki account or cloud sync. The app goes online only for features that need it:

- Problem statements are downloaded from LeetCode, and the Python runtime from a CDN.
- **Visualize** sends your code to [Python Tutor](https://pythontutor.com).
- AI feedback sends the attempt you choose to Google Gemini.
- Reminder emails go through Resend.
- Embedded videos, Google Docs and the browser pane load their own websites.

Set a passcode before making the app reachable from other devices.

## Development

Built with Next.js, React, PostgreSQL, Drizzle and Electron.

```bash
pnpm typecheck
pnpm lint
pnpm test                # leave DATABASE_URL unset to run unit tests only
pnpm test:knowledge-db   # creates and drops its own temporary database
```

GitHub Actions runs the same checks on every push.

## Documentation

- [User guide](docs/user-guide/overview.md): how to use each part of the app
- [Feature reference](docs/feature-reference.md): detailed behavior and limits
- [System design](docs/system-design/README.md): architecture and design notes
- [Database schema](docs/erd.md)
- [Troubleshooting](docs/user-guide/troubleshooting.md)
