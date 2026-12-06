-- One row per user, Bangkok date and exercise: the sets done that day, saved when /lyfta/workouts is called.
CREATE TABLE IF NOT EXISTS lyfta_exercise_days (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  performed_on DATE NOT NULL,
  exercise_key TEXT NOT NULL, -- 'id:<lyfta exercise id>', or 'name:<lowercase name>' when Lyfta sends no id
  exercise_id BIGINT,
  name TEXT NOT NULL,
  sets JSONB NOT NULL CHECK (jsonb_typeof(sets) = 'array'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, performed_on, exercise_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON lyfta_exercise_days TO app_user;

-- down (manual, destroys data): DROP TABLE lyfta_exercise_days;
