CREATE TABLE IF NOT EXISTS expense_categories (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(40) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40),
  color_key VARCHAR(20) CHECK (color_key ~ '^[a-z0-9_-]{1,20}$'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_expense_categories_id_user UNIQUE (id, user_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_expense_categories_user_name ON expense_categories (user_id, lower(name));

-- Composite FK + ON DELETE SET NULL (category_id) requires PostgreSQL 15+.
-- The column list nulls only category_id and keeps user_id NOT NULL intact.
CREATE TABLE IF NOT EXISTS fixed_costs (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  day_of_month SMALLINT NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  category_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_fixed_costs_category FOREIGN KEY (category_id, user_id)
    REFERENCES expense_categories (id, user_id) ON DELETE SET NULL (category_id)
);
CREATE INDEX IF NOT EXISTS ix_fixed_costs_user_order ON fixed_costs (user_id, created_at, id);
CREATE INDEX IF NOT EXISTS ix_fixed_costs_user_category ON fixed_costs (user_id, category_id);

CREATE TABLE IF NOT EXISTS extra_expenses (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(60) NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  spent_on DATE NOT NULL CHECK (spent_on BETWEEN DATE '2000-01-01' AND DATE '2100-12-31'),
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  category_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_extra_expenses_category FOREIGN KEY (category_id, user_id)
    REFERENCES expense_categories (id, user_id) ON DELETE SET NULL (category_id)
);
CREATE INDEX IF NOT EXISTS ix_extra_expenses_user_date ON extra_expenses (user_id, spent_on, created_at, id);
CREATE INDEX IF NOT EXISTS ix_extra_expenses_user_category ON extra_expenses (user_id, category_id);

CREATE TABLE IF NOT EXISTS finance_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  categories_seeded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- down (manual, destroys data): DROP TABLE finance_profiles; DROP TABLE extra_expenses; DROP TABLE fixed_costs; DROP TABLE expense_categories;
