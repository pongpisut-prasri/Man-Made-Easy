-- Per-user UI theme NAME only. NULL = never set (frontend picks its own default).
-- No new grant: migration 002 already grants SELECT, INSERT, UPDATE, DELETE on users to app_user.
ALTER TABLE users ADD COLUMN theme VARCHAR(50) NULL;

-- down: ALTER TABLE users DROP COLUMN theme;
