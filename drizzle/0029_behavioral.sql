CREATE TABLE behavioral_stories (
  note_id text PRIMARY KEY REFERENCES knowledge_notes(id) ON DELETE CASCADE,
  level text NOT NULL DEFAULT 'senior', ready boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE TABLE behavioral_questions (
  id text PRIMARY KEY, title text NOT NULL, focus text[] NOT NULL DEFAULT '{}',
  kind text NOT NULL DEFAULT 'experience', company text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE TABLE behavioral_story_questions (
  note_id text NOT NULL REFERENCES behavioral_stories(note_id) ON DELETE CASCADE,
  question_id text NOT NULL, PRIMARY KEY(note_id, question_id)
);
--> statement-breakpoint
CREATE TABLE behavioral_attempts (
  id text PRIMARY KEY, question_id text NOT NULL, question_title text NOT NULL,
  question_focus text[] NOT NULL DEFAULT '{}',
  story_id text REFERENCES knowledge_notes(id) ON DELETE SET NULL, story_snapshot jsonb,
  target_level text NOT NULL, company text NOT NULL DEFAULT '', duration_seconds integer NOT NULL,
  file_name text UNIQUE, mime_type text NOT NULL, byte_size integer NOT NULL,
  review jsonb NOT NULL DEFAULT '{"ratings":{},"strengths":"","improve":"","followUp":""}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX behavioral_attempts_question_idx ON behavioral_attempts(question_id, created_at);
