# Active recall for Notes and Study

Question-and-answer cards are attached to existing learning sources. They use
`ts-fsrs` 5.4.2 (FSRS-6), with a 90% target retention, short learning steps enabled,
and deterministic scheduling without fuzz. This integrates the maintained
[TypeScript FSRS scheduler](https://github.com/open-spaced-repetition/ts-fsrs);
we do not implement a new memory model. Coding-problem scheduling is unchanged.

## Create and manage

- In Notes or Study notes, select rendered text, rich text, or a Markdown passage,
  then choose **Create recall question from selection**. The selected text fills
  the answer. Enter a question yourself and edit the answer before saving.
- The same control also supports creating a question without a selection.
- In PDFs, selected text can create a question directly from the reader toolbar.
  Saved highlights/annotations/bookmarks have the same action in Study context.
- YouTube sources have **Recall this moment**, capturing the current timestamp
  and playlist video ID when clicked. The dialog shows the captured timestamp;
  saved cards show **Watch from mm:ss**, which opens the material at that moment.
  Capture waits until the player has a valid video and timestamp.
- **Recall cards for this note/topic** lists associated cards with answer reveal,
  editing, suspension/resumption, deletion, and a link to Review. Study topic
  lists include its materials. Review also offers **Manage all recall cards**,
  including suspended cards and cards whose sources were removed. Suspension
  retains scheduling/history.

Source documents are explicitly flushed before creating a card from a block.
Draft-recovery and conflict states prevent capture until resolved. Answers use
Markdown (up to 16,000 characters); questions are limited to 4,000. Existing
plain-text cards retain their presentation until explicitly edited.
Creation uses a stable UUID for retrying a save. No AI call is made.

## Review

Open **Review → Active recall · Notes & Study**. Cards due at the current time
appear in batches of up to 100. Try answering, reveal the answer, then rate
**Again / Hard / Good / Easy**. The server applies FSRS, stores the next due time,
and appends review history. Early relearning steps can become due within minutes;
refresh to load them when due. Each finished rating shows its next review time.

Ratings lock the card row and compare its version. A request UUID makes a retry
idempotent; a concurrent edit/rating produces a conflict instead of counting
again. Edits use the same version protection and preserve scheduling. Questions
and answers remain available if their source is removed; unavailable source links
are hidden. Source links return to the note block, PDF page/highlight, or video
moment. Block targets receive focus and a short visual highlight.

## Storage and backup

Migration `0032_recall_cards` adds:

- `recall_cards`: question/answer, source references and title snapshot, serialized
  FSRS state, indexed due time, suspension, optimistic version, and timestamps.
- `recall_reviews`: stable request ID, card, rating, prior version, before/after
  schedules, and review timestamp.

Source foreign keys use SET NULL, keeping cards on permanent source deletion.
Deleting a card cascades to its review history. The optional `recall` collection
in portable JSON/ZIP backups contains cards and reviews, with source IDs and all
FSRS fields. Restore runs after Notes and Study restore; missing sources clear
optional links. Older backups without recall data retain existing cards, with
links cleared if the restore replaces the original sources. Database backups
include both tables.

`lib/recall.ts` holds shared validation; `lib/recall-scheduler.ts` wraps FSRS;
`app/recall/actions.ts` handles validated mutations; `lib/recall-storage.ts`
handles listings and backup storage. The scheduler stays on the server. UI under
`components/recall/` reuses existing dialogs, source editors, and Review navigation.

## Verification

Unit tests cover the four FSRS ratings, continued scheduling, bounded content,
and invalid backup references. The isolated database test covers source ownership,
notes/PDF/video links, concurrent idempotent ratings, stale versions, suspension,
backup restoration, and source-deletion survival:

```
npm run test:knowledge-db -- tests/recall-db.test.ts
```

## Decks, tags, and Anki text exchange

Migration `0033_recall_decks` adds deck names (default **General**), tags, imported
source URLs and stable import keys. Each card belongs to one deck and retains
its original source references. A Study source suggests the topic's deck name;
standalone notes and manually added cards start in General. Choose an existing
deck or type a new name in the create/edit form. Decks exist while they contain
cards; moving all cards into another deck merges them without resetting FSRS.
Review and card management can filter by deck; management can also filter a tag.

**Review → Active recall → Decks · Import / export for Anki** provides standalone
card creation, deck moves, and CSV/TSV exchange. Text parsing/writing reuses Papa
Parse. Rich front/back, reversed, and numbered cloze cards are supported. Native `.apkg` exchange is now available as described below. AnkiConnect and
AnkiWeb/review-history synchronization remain separate future work.

Export includes Anki separator/HTML/deck/tag directives, Front, Back, Deck, Tags,
ID, Source, and App data columns. Front/Back use sanitized HTML with formatting, image URLs, and Anki-compatible LaTeX.
Source links are also appended to the answer. In Anki's Basic import, map Front
and Back; ignore the extra ID/Source/App data fields if prompted. Anki can match existing
notes by their first field. Our app IDs are regular fields, not invented Anki
GUIDs. Source links use the app address used for export, which must be reachable
from the device opening the link. Export is limited to 20,000 cards per request.

Import accepts UTF-8 files up to 2 MB and 1,000 rows, including Anki text headers,
quoted multiline fields, comma/tab/semicolon separators, optional IDs/GUIDs,
decks, tags and HTTP(S) source URLs. The user maps fields and previews normalized
rows. HTML can be converted to Markdown with formatting and HTTP(S) image links. Front-column cloze text expands into separately scheduled numbered cards; Back is extra explanation. Audio/video and unresolved Anki image filenames are flagged as invalid.
**Import valid rows** explicitly skips invalid rows and file duplicates; the
result reports all added/updated/skipped/invalid counts.

Duplicate detection uses an exported app ID, an external ID/GUID, or deck/front
text. The default skips existing cards. Explicit content updates preserve source
links, suspension and scheduling. Ambiguous matching fronts require an ID. The
server recomputes the preview fingerprint before importing and checks optimistic
versions during updates. A concurrent change rolls back the operation. Imported
new cards get a fresh FSRS schedule; no external review history is inferred.
Portable app backups retain decks, tags, import identities and schedules; older
backups fill General/empty tags during restore.

## Rich cards, reversed cards, cloze, and math

Migration `0034_numerous_flatman` adds a JSON presentation field (`format`,
`cloze`). Existing cards default to plain text and keep their schedules. New
cards use Markdown, edited through our existing lazy-loaded Tiptap block editor.
The toolbar provides formatting, links, inline/fenced code, image uploads, cloze
wrapping of selected words, and LaTeX insertion. Write/Markdown/Preview modes
remain available; Preview and review render math through remark-math and KaTeX
with trust disabled. HTML is not executed in card Markdown.

Basic + reversed creates two independent cards in one transaction. Each cloze
number creates a card containing the original text and that number; repeated
numbers hide several passages together. Syntax is `{{c1::answer::optional hint}}`.
The Back field is optional extra explanation for cloze cards. Revealing replaces
the blanks with the full text. A card must retain its matching cloze marker when
edited. Generated siblings are independent, including content edits and grading;
there is no shared Anki note/template model yet. Creation retries reuse stable
derived IDs and do not duplicate generated cards.

Uploaded images reuse `journal_assets`: database bytes, referenced by
`/api/assets/:id`. Full backups include these bytes and remap image references
on restore. External image URLs remain external. Uploads abandoned before saving
can leave unused assets, matching the journal upload behavior.

Text exports materialize each cloze as an Anki **Basic** front/back question;
they do not claim native Cloze note-type export. Image URLs are absolute and must
be reachable from Anki. CSV/TSV does not bundle media files. Math exports using
Anki's `\(inline\)` and `\[display\]` syntax. An extra App data column preserves
original Markdown, plain-text presentation, and cloze markers when reimporting
an unmodified export into our app. If Front/Back were edited externally, those
fields take precedence. Import sanitizes HTML before conversion with Turndown.
Scheduling/history is always local and retained on content updates.

Validation includes unit tests for cloze hiding and sanitized math/HTML, database
tests for independent schedules and idempotent generation, text round trips, and
image backup/restoration:

```
npm run test:knowledge-db -- tests/recall-rich-db.test.ts tests/recall-text-db.test.ts tests/recall-db.test.ts
```

### Video source playback

Recall source links to the currently mounted material dispatch a cancelable
`study-video-seek` event. The matching unit's player handles it in place, reveals
the source pane, seeks, and starts playback. Repeated clicks work even when the
URL would be identical. Other units/materials keep normal navigation with `t`
and `video` query parameters. Explicit timestamp navigation requests playback;
ordinary saved-position restoration retains the non-autoplay intent.

`lib/study-video-playback.ts` queues the latest target until the iframe's onReady
event. Same-video jumps use seekTo + playVideo; different playlist videos use
loadVideoById with startSeconds. Ordinary restoration can cue the video instead.
If YouTube reports autoplay blocked, a user-triggered Play from saved timestamp
button retries the requested target. Position autosaves do not re-cue or rewind
the player. Tests cover readiness races, repeated jumps, playlist video changes,
and disposal.

## Dedicated Cards workspace and review controls

The primary **Cards** navigation opens `/cards`: deck summaries, a focused Study
view, Browse (content search, deck/tag filters, edit/suspend/delete), and native
Anki/text transfers. The coding Review page links here. Existing recall creation
controls in Notes/Study remain available. Decks remain implicit in card metadata.
New counts exclude suspended cards and use FSRS state 0; Learning uses states 1/3;
Due counts only state 2 cards ready now. Ready now includes due new/learning cards.

Study uses Space to reveal and 1–4 to rate, without intercepting typing in form
fields/editors or dialogs. The server calculates interval previews with the same
FSRS options as grading. Undo locks the card, verifies the graded version is
still current, restores the pre-rating schedule, removes that review, and advances
the optimistic version. Repeated Undo requests cannot revert another rating.

## Native Anki packages

The `.apkg` implementation uses official `anki==26.9.3`, installed with
`npm run prepare:anki` into ignored `.venv-anki/`. This is an optional one-time
setup rather than dev/prebuild work; `ANKI_PYTHON` overrides its executable.
`lib/anki-package.ts` orchestrates bounded Python child processes using argument
arrays and temporary collections. `scripts/anki-package.py` uses Anki's own
collection import/export and card rendering. It does not access a desktop Anki
profile, execute template JavaScript in the app, or synchronize AnkiWeb.

- Export: native Basic and Cloze models, decks (including `::` hierarchy), tags,
  math, source links and database image bytes. Independent app cloze cards each
  export as one Cloze note with its target normalized to c1; other deletions are
  revealed. Reversed app cards export as separate Basic notes.
- Stable Anki GUIDs and stable notetype IDs make repeated package exports match
  existing notes in Anki. Encoded custom metadata preserves original app IDs,
  Markdown/presentation/cloze numbering and source content on unmodified return
  trips. Encoding prevents Anki's media normalizer rewriting the metadata.
  Content edited in Anki takes precedence; its original app identity still
  supports an explicit content update, without resetting the local schedule.
- Import: official backend handles native package variants. Standard Anki Basic,
  reversed, and Cloze cards import. Custom types use rendered card faces, with
  HTML sanitized before Markdown conversion. Native cloze ordinals stay separate.
  Missing media, audio/video and unsupported content are surfaced as invalid rows
  by the common import preview. Interactive custom types and image occlusion are
  not guaranteed to render faithfully and require conversion.
- Media is staged under temporary opaque IDs for preview, never saved to the app
  database before confirmation. Confirmed imports insert only needed image bytes
  and cards in one transaction, replacing preview references with local asset
  URLs. Existing card schedules, suspension and source links survive updates.
- No external scheduling/history is copied in either direction. These are deck
  content transfers, not synchronization.

The shared planner moved to `lib/recall-import-storage.ts`; text Server Actions
are thin wrappers. `/api/recall/package` provides GET export and POST
preview/commit. It validates the preview fingerprint again before mutation.
Imported files are limited to 50 MB / 1,000 cards; exports to 2,000 cards and
50 MB local image data. Outer ZIP size/file-count checks and a process timeout
bound package processing. Staged previews expire after one hour, cleaned during
subsequent uploads. Export temp files are always removed.

Tests use Anki's actual backend to verify Basic/Cloze/media round trips, ordinary
Anki reversed/Cloze exports, repeated-export deduplication inside Anki, original
identity after external edits, and transactional media/schedule handling. They do
not claim a separately launched desktop/mobile Anki GUI was tested.
