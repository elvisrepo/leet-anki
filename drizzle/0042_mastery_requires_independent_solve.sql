-- Mastery now requires at least one independent solve; solved_at records the first one.
UPDATE "progress" SET "status" = 'attempted' WHERE "status" = 'mastered' AND "solved_at" IS NULL;
