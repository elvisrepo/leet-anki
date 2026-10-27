# Behavioral preparation

Behavioral lives under Practice alongside Coding, System Design, and Review. Study remains the home for supporting books, videos, and other materials. This implementation covers story preparation, question selection, spoken practice, saved attempts, and manual rubric review. It does not send audio to Gemini or create AI scores.

## Preparation model

A story is an existing `knowledge_notes` document registered in `behavioral_stories`. New stories receive STAR plus Reflection, introduction, or motivation block templates. Existing notes can be registered without changing their content, folder, tags, or ID. Stories reuse the journal block editor, image and drawing assets, wiki links, Markdown export, optimistic version checks, autosave, local draft recovery, and Notes Trash.

`behavioral_story_questions` is a many-to-many relation between story notes and questions. This preparation relation does not manufacture wiki links or global graph edges. Story tags remain searchable note tags. Questions include 24 original prompts organized around the handbook's themes; source links point to the handbook's collection rather than presenting these prompts as a verbatim reproduction or current company question guarantees. Custom questions can include company/team labels and focus areas.

The coverage display shows which themes are represented by tags or question links. It does not claim interview readiness. “Ready to rehearse” is explicitly set by the learner.

## Practice and audio

`/behavioral/practice/[id]` provides question, guide, and rubric information; the existing story editor; an optional context sidebar; and a focused audio recorder. The editor flushes before recording starts. The server then loads the saved story for an immutable snapshot, and notes hide by default during the response.

The recorder reuses the existing microphone capture constraints, mono Web Audio filter/gain/analyser graph, mic-test component, MediaRecorder, and installed WebM duration writer. The bounded speech session defaults to 15 seconds for mic tests and allows a maximum of 600 seconds for practice. Behavioral defaults to echo cancellation off and browser noise suppression/automatic gain off, matching the learner's headphone preference. Keyboard-rumble filters remain active. Microphone, gain, echo, and browser processing can be tested before an answer.

Audio stays in browser memory until Save. A local preview and download allow recovery after a failed upload. Navigating away warns about unsaved audio. Streams, audio contexts, timers, and object URLs are released on completion, discard, or unmount. No local microphone monitoring is connected to speakers.

`POST /api/behavioral/attempts` accepts multipart audio plus captured attempt metadata. It bounds the body even without Content-Length, validates audio type/size, duration, level, question, and snapshot blocks, and stores audio through the existing recording-file storage module. Files are limited to 20 MB, independently of the 10-minute duration bound. Client-generated attempt IDs make upload retries idempotent. A file is not removed after an ambiguous DB response if a committed attempt references it.

Replay, HEAD, download, and byte ranges share `lib/recording-response.ts` with coding attempt replay. Recorded audio is file-backed under `media/attempt-recordings` or `ATTEMPT_RECORDING_DIR`; `behavioral_attempts` stores metadata, question title/focus, company, target level, self-review, and story snapshot. The current question, story, or note can change without rewriting an old attempt.

## Review and history

`/behavioral/attempts/[id]` provides audio playback, download, a read-only rendering of the saved story blocks, and manual reflection. The eight focus areas are motivation, initiative, ambiguity, perseverance, conflict resolution, empathy, growth, and communication. Ratings describe positive, mixed, or weak evidence, or explicitly “Not observed.” Written fields capture strengths, improvements, and follow-up questions. There are no automatic scores or hiring predictions. Target level supplies a scope lens; it does not infer seniority from one response.

Deleting an attempt removes its recording while keeping the live story. Trashing a note hides its story from the bank. Permanently deleting that note removes story registration and question links, but old attempts retain their snapshots and set the live story reference to null. The asset collector checks behavioral snapshots so their image blocks remain protected.

## Data and backup

Migrations `0029_behavioral` and `0030_behavioral_constraints` add the four tables and align generated constraint names. Drizzle's `0030_snapshot.json` captures the schema for future migrations.

Portable exports include registrations, custom questions, question links, attempt metadata, self-reviews, snapshots, and their image assets. Restore remaps image IDs in snapshots. Recording files are deliberately not embedded in portable metadata exports, matching current coding-video backup behavior; restored attempts clearly show when audio is unavailable. Database dumps retain all table data, but recording files still require a separate copy of the recording directory.

## Sources and future work

- [Preparation approach](https://www.techinterviewhandbook.org/behavioral-interview/)
- [Question themes](https://www.techinterviewhandbook.org/behavioral-interview-questions/)
- [Behavioral evaluation criteria and seniority](https://www.techinterviewhandbook.org/behavioral-interview-rubrics/)

A future AI review must accept the spoken answer or a transcript. Prepared story notes alone are not evidence of actual delivery. Any such review should use explicit submission, existing quota controls, evidence-based feedback, and separate behavioral contracts instead of reusing the coding/sketch schema.
