-- Per account: exercise names with their image LINK (not the file), and workout programs.
CREATE TABLE IF NOT EXISTS lyfta_exercises (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
  image TEXT CHECK (image LIKE 'https://%' AND length(image) <= 2000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, name)
);
CREATE TABLE IF NOT EXISTS workout_programs (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  programs JSONB NOT NULL CHECK (jsonb_typeof(programs) = 'array'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON lyfta_exercises, workout_programs TO app_user;
-- down (manual, destroys data): DROP TABLE lyfta_exercises, workout_programs;
