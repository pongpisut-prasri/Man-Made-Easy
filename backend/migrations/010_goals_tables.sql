CREATE TABLE IF NOT EXISTS goals (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  type VARCHAR(8) NOT NULL CHECK (type IN ('todo', 'steps')),
  freq VARCHAR(8) CHECK (freq IN ('daily', 'weekly', 'monthly')),
  period VARCHAR(10),
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- freq/period only for todo goals
  CONSTRAINT ck_goals_todo_cols CHECK ((type = 'todo') = (freq IS NOT NULL AND period IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_goals_user_pos ON goals (user_id, position, id);

CREATE TABLE IF NOT EXISTS goal_steps (
  id UUID PRIMARY KEY,
  goal_id UUID NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  parent_step_id UUID REFERENCES goal_steps(id) ON DELETE CASCADE,
  title VARCHAR(80) NOT NULL CHECK (char_length(btrim(title)) >= 1),
  done BOOLEAN NOT NULL DEFAULT false,
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- "one level only" for parent_step_id is enforced in the service.
CREATE INDEX IF NOT EXISTS ix_goal_steps_goal ON goal_steps (goal_id, position, created_at);
CREATE INDEX IF NOT EXISTS ix_goal_steps_parent ON goal_steps (parent_step_id) WHERE parent_step_id IS NOT NULL;

-- down (manual, destroys data): DROP TABLE goal_steps; DROP TABLE goals;
