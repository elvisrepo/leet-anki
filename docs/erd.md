# Database ERD

PostgreSQL 16, run locally via Docker (`docker` container `leet-anki-db`), database `leet_anki`,
user `leet`, port `5433` (`postgres://leet:leet@localhost:5433/leet_anki`).

Schema source of truth: `lib/db/schema.ts` (Drizzle ORM); migrations live in `drizzle/`.

```mermaid
erDiagram
    topics ||--o{ problems : "topic_id (cascade)"
    problems ||--o| progress : "problem_id (cascade)"
    problems ||--o{ attempts : "problem_id (cascade)"
    problems ||--o{ attempt_recordings : "problem_id (cascade)"
    attempts ||--o| attempt_recordings : "attempt_id (cascade)"
    problems ||--o| design_boards : "problem_id (cascade)"
    problems ||--o| problem_descriptions : "problem_id (cascade)"
    problems ||--o| problem_code : "problem_id (cascade)"
    journal_entries }o..o{ journal_assets : "image block assetIds (JSON, no FK)"

    topics {
        serial id PK
        text slug UK
        text name
        integer sort_order
    }

    problems {
        serial id PK
        text slug UK
        text title
        text track "dsa | design"
        difficulty difficulty
        integer topic_id FK
        integer order_in_topic
        text leetcode_url
        text neetcode_url
        boolean is_premium
        text_array pattern_tags
        text_array interview_prompts
    }

    progress {
        integer problem_id PK, FK
        status status
        timestamptz first_attempt_at
        timestamptz last_attempt_at
        timestamptz solved_at
        date next_review_date
        integer success_streak
        real ease_factor
        integer interval_days
        integer repetitions
        integer total_attempts
        outcome last_outcome
        text key_insight
        text common_mistake
        text notes
        timestamptz updated_at
    }

    attempts {
        serial id PK
        integer problem_id FK
        timestamptz attempted_at
        date study_date
        outcome outcome
        integer duration_seconds
        text notes
        text code "Python solution snapshot"
        jsonb scene "Excalidraw snapshot of the solve board"
    }

    attempt_recordings {
        serial id PK
        integer problem_id FK
        integer attempt_id FK "unique; null while an unattached draft"
        text mime_type
        integer duration_seconds
        text file_name "unique; null for legacy DB audio"
        integer byte_size
        bytea bytes "legacy audio; null for file-backed video"
        timestamptz created_at
    }

    settings {
        integer id PK "single row, id = 1"
        text timezone
        integer daily_new_target
        integer daily_review_cap
        text theme
        text scheduler "ladder | sm2"
    }

    reminder_log {
        serial id PK
        date study_date UK
        timestamptz sent_at
        integer due_count
    }

    design_boards {
        integer problem_id PK, FK
        jsonb scene "live Excalidraw scene"
        timestamptz updated_at
    }

    problem_descriptions {
        integer problem_id PK, FK
        text html "sanitized LeetCode statement"
        text python3 "Python 3 starter; '' = none, null = not fetched"
        timestamptz fetched_at
    }

    problem_code {
        integer problem_id PK, FK
        text code "working Python draft from the solve workspace"
        timestamptz updated_at
    }

    journal_entries {
        serial id PK
        date entry_date
        text title
        jsonb blocks "array of text/code/drawing/image/video/problem blocks"
        timestamptz created_at
        timestamptz updated_at
    }

    journal_assets {
        serial id PK
        text mime_type
        bytea bytes
        timestamptz created_at
    }
```

## Enums

| Enum | Values |
| --- | --- |
| `difficulty` | `easy`, `medium`, `hard` |
| `outcome` | `independent`, `hints`, `solution`, `fail` |
| `status` | `not_started`, `attempted`, `solved`, `mastered` |

## Notes

- `progress`, `design_boards`, `problem_descriptions` and `problem_code` are 1:1 with `problems` (the FK is their PK).
- `attempts.scene` holds a per-attempt snapshot of the solve workspace board taken at log time; `design_boards.scene` is the single live board per problem. `attempts.code` holds the Python solution snapshot from the editor at log time, and `attempts.duration_seconds` the timer time spent.
- `attempt_recordings` stores one optional screen + microphone replay per attempt (`attempt_id` unique), or an unattached draft while recording/uploading. New videos live outside Postgres under `ATTEMPT_RECORDING_DIR` (default `media/attempt-recordings`) and the row keeps `file_name` / `byte_size`; `bytes` remains for legacy pre-video audio. Videos are capped at 500MB / 2h (legacy audio at 60MB / 2h). Unattached drafts and their files are deleted on discard and swept after 7 days; attached recordings cascade with their attempt and their files are removed by reset/import cleanup.
- `journal_entries.blocks` is JSON (no relational tables); `image` blocks reference `journal_assets.id`, validated in application code — there is no DB foreign key.
- `settings` and `reminder_log` have no relations.
- Indexes: `progress_next_review_date_idx`, `attempts_problem_idx (problem_id, attempted_at)`, `attempts_study_date_idx`, `attempt_recordings_problem_idx`, `attempt_recordings_attempt_unique (attempt_id)`, `attempt_recordings_file_name_unique (file_name)`, `journal_entries_entry_date_idx`.
