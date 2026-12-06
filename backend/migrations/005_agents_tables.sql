CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(64) NOT NULL CHECK (name ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description VARCHAR(1024) NOT NULL CHECK (char_length(btrim(description)) >= 1),
  instructions TEXT NOT NULL CHECK (char_length(btrim(instructions)) >= 1 AND char_length(instructions) <= 20000),
  tools TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(tools) <= 30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_agents_user_name ON agents (user_id, name);
CREATE INDEX IF NOT EXISTS ix_agents_user_created ON agents (user_id, created_at DESC, id DESC);

-- down (manual, destroys data): DROP TABLE agents;
