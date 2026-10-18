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

## Reminders

Daily email digest (due count, overdue warning, streak) via Resend:

- Set `RESEND_API_KEY` and `REMINDER_TO_EMAIL` in `.env` (see `.env.example`).
- Send manually: `pnpm remind` (add `--force` to resend the same day).
- HTTP trigger: `GET|POST /api/reminders/send` (add `?force=1` to bypass the once-a-day dedupe). Send it at your preferred time with cron/systemd, or deploy and let Vercel Cron fire it — `vercel.json` schedules 16:00 UTC daily (~18:00 Europe/Rome in summer). Protect deployed calls with `CRON_SECRET`.

## Journal

A free-form log of what you did, under the **Journal** tab:

- Entries are dated (multiple per day allowed) with an optional title and an ordered stack of **text**, **drawing** (Excalidraw), **image** and **video** (YouTube/Vimeo) blocks, with reorder/remove controls.
- Autosaves as you type or draw (1.5s debounce). Images can be uploaded or pasted anywhere on the editor page, are stored in Postgres (`journal_assets`) and served via `/api/assets/[id]` — 5MB per image, 10MB per entry, 4MB per drawing.
- "New entry + today's activity" (or "Insert this day's activity" in the editor) pre-fills a text block summarizing that day's attempts: outcomes, minutes logged and streak.
- Journal entries are not yet part of JSON export/backup or `pnpm reset` (tracked in T604).

## Backup & reset

- **Export:** Settings → *Export JSON* (or `GET /api/export`). The payload includes settings, progress, attempts and system-design whiteboards (`designBoards`, one entry per board, keyed by problem slug like everything else). Board scenes are capped at 4MB each, matching the whiteboard autosave limit.
- **Import:** Settings → *Import backup*. Import replaces progress, attempts and settings. `designBoards` is replaced too **when the backup contains the field**; backups exported before boards existed leave your current boards untouched.
- **Reset:** `pnpm reset` clears attempts, progress and the reminder log (for cleaning up simulated data) and **preserves design boards**, problems, topics and settings.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
