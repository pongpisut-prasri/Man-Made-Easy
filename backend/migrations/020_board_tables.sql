CREATE TABLE IF NOT EXISTS board_projects (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(40) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_board_projects_user ON board_projects (user_id, position, id);

CREATE TABLE IF NOT EXISTS board_columns (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 1),          -- no max length (B10)
  color VARCHAR(7) CHECK (color ~ '^#[0-9a-f]{6}$'),
  position INT NOT NULL,
  UNIQUE (id, project_id)                                           -- target of the composite FK below
);
CREATE INDEX IF NOT EXISTS ix_board_columns_project ON board_columns (project_id, position);

CREATE TABLE IF NOT EXISTS board_fields (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  name VARCHAR(30) NOT NULL CHECK (char_length(btrim(name)) >= 1),
  type VARCHAR(6) NOT NULL CHECK (type IN ('text', 'number', 'date', 'link')),
  position INT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_board_fields_project ON board_fields (project_id, position);

CREATE TABLE IF NOT EXISTS board_cards (
  id UUID PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES board_projects(id) ON DELETE CASCADE,
  column_id UUID NOT NULL,
  title VARCHAR(80) NOT NULL CHECK (char_length(btrim(title)) >= 1),
  description VARCHAR(500) NOT NULL DEFAULT '',
  priority VARCHAR(4) CHECK (priority IN ('low', 'mid', 'high')),
  due_date DATE,
  color VARCHAR(7) CHECK (color ~ '^#[0-9a-f]{6}$'),
  tags JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(tags) = 'array' AND jsonb_array_length(tags) <= 8),
  field_values JSONB NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(field_values) = 'object'),
  position INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (column_id, project_id) REFERENCES board_columns (id, project_id)   -- a card can only sit in a column of its own project
);
CREATE INDEX IF NOT EXISTS ix_board_cards_column ON board_cards (project_id, column_id, position, id);

-- down (manual, destroys data): DROP TABLE board_cards; DROP TABLE board_fields; DROP TABLE board_columns; DROP TABLE board_projects;
