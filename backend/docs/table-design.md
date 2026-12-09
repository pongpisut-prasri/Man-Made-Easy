# Table Design - Auth

DB engine (D1, decided provisionally): PostgreSQL on Supabase. Migrations are plain numbered `.sql` files (D2) and are the source of truth; the DDL below is the content of `migrations/001_init.sql`. App access uses `pg` with parameterized queries.

## ER overview

```
users 1 --- * auth_identities
users 1 --- * refresh_tokens
```

## users

| Column | Type | Null | Notes |
|--------|------|------|-------|
| id | UUID PK | no | app-generated (UUID v4/v7); not guessable, safe to expose |
| email | VARCHAR(254) | no | stored lower-case; UNIQUE |
| password_hash | VARCHAR(255) | yes | NULL for Google-only users; bcrypt (bcryptjs) output |
| display_name | VARCHAR(100) | yes | |
| avatar_url | VARCHAR(500) | yes | from Google |
| email_verified_at | TIMESTAMPTZ | yes | set when user is created via Google (verified email); local register = NULL (no verify flow yet, D6). Gate for Google linking: NULL -> never auto-link (409) |
| theme | VARCHAR(50) | yes | UI theme NAME only (migration 009). NULL = never set (default); the frontend picks its own default. Format checked by the API, not by a CHECK |
| status | VARCHAR(20) | no | `active` (default) / `disabled`; CHECK constraint |
| created_at | TIMESTAMPTZ | no | default now() |
| updated_at | TIMESTAMPTZ | no | default now(), updated by app |

Constraints/indexes: `UNIQUE(email)`; CHECK `status IN ('active','disabled')`.

## auth_identities

One row per external provider account linked to a user. Local password is NOT a row here (it lives on users).

| Column | Type | Null | Notes |
|--------|------|------|-------|
| id | UUID PK | no | |
| user_id | UUID FK -> users.id | no | ON DELETE CASCADE |
| provider | VARCHAR(20) | no | `google` (CHECK, extend later) |
| provider_user_id | VARCHAR(255) | no | Google `sub` (stable; never key on email) |
| email | VARCHAR(254) | yes | email at link time, informational |
| created_at | TIMESTAMPTZ | no | |

Constraints: `UNIQUE(provider, provider_user_id)`; `UNIQUE(user_id, provider)`; index on `user_id` (covered by the second unique).

## refresh_tokens

Stores only a SHA-256 hash of the token (raw token is shown to client once). Supports rotation + reuse detection via `family_id`.

| Column | Type | Null | Notes |
|--------|------|------|-------|
| id | UUID PK | no | |
| user_id | UUID FK -> users.id | no | ON DELETE CASCADE |
| family_id | UUID | no | shared by all tokens descended from one login |
| token_hash | CHAR(64) | no | hex SHA-256; UNIQUE |
| expires_at | TIMESTAMPTZ | no | now + 30d |
| revoked_at | TIMESTAMPTZ | yes | set on rotation/logout/reuse |
| replaced_by_id | UUID | yes | next token in the chain (audit) |
| user_agent | VARCHAR(255) | yes | |
| ip | VARCHAR(45) | yes | |
| created_at | TIMESTAMPTZ | no | |

Indexes: `UNIQUE(token_hash)`; `(user_id)`; `(family_id)`; `(expires_at)` for cleanup job (delete rows expired > 7 days).

## DDL (PostgreSQL) - migrations/001_init.sql

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255),
  display_name VARCHAR(100),
  avatar_url VARCHAR(500),
  email_verified_at TIMESTAMPTZ,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE auth_identities (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(20) NOT NULL CHECK (provider IN ('google')),
  provider_user_id VARCHAR(255) NOT NULL,
  email VARCHAR(254),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id),
  UNIQUE (user_id, provider)
);

CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_id UUID,
  user_agent VARCHAR(255),
  ip VARCHAR(45),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_refresh_user ON refresh_tokens(user_id);
CREATE INDEX ix_refresh_family ON refresh_tokens(family_id);
CREATE INDEX ix_refresh_expires ON refresh_tokens(expires_at);
```

## Migrations (D2)

- Files: `migrations/001_init.sql`, `002_*.sql`, ... applied in numeric order. Never edit an applied file; add a new one.
- Runner `src/db/migrate.ts` (`npm run migrate`): connects with `MIGRATION_DATABASE_URL` (privileged role, env only), creates `schema_migrations(filename text primary key, applied_at timestamptz default now())` if missing, applies each unapplied file in its own transaction, records the filename. Stores/logs no secrets (never prints the URL).
- `schema_migrations` is owned by the migration role; the app role has no access to it.

## App DB role (least privilege)

Separate role `app_user` (name is a placeholder). Migration files contain NO password. Role creation and password are set out-of-band by the owner (Supabase SQL editor / dashboard), and the password goes only into `DATABASE_URL` env. Grants (put in a migration, passwordless; the role must exist first):

```sql
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, auth_identities, refresh_tokens TO app_user;
-- no CREATE/ALTER/DROP/TRUNCATE, no grants on schema_migrations
```
Out-of-band step (not in repo): `CREATE ROLE app_user LOGIN PASSWORD '<set by owner>';`

## Access rules

All queries parameterized (`pg`, `$1..$n`; no string concatenation). The app connects only as `app_user`; DDL only via the migration role. On Supabase use the pooler/connection string that supports the role; keep `sslmode=require`.

## Agents (see `agents-design.md`)

Migrations `005`/`006` are already applied (v1 shape, with `instructions`/`tools`); do not edit them. Revision v2 is the new `007`/`008` below. Final table after 007:

| Column | Type | Null | Notes |
|--------|------|------|-------|
| id | UUID | no | PK, app-generated |
| user_id | UUID | no | FK users(id) ON DELETE CASCADE |
| name | VARCHAR(64) | no | CHECK `^[a-z0-9-]+$`; unique per user |
| description | VARCHAR(1024) | no | CHECK btrim non-empty; multi-line allowed |
| sections | JSONB | no | default `'[]'`; array of `{type, body}` max 8, order = array order |
| created_at / updated_at | TIMESTAMPTZ | no | default now(); updated_at set by app |

Original `005` (history only):
```sql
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
-- down: DROP TABLE agents;
```
`006_agents_grants.sql` (applied): `GRANT SELECT, INSERT, DELETE ON agents TO app_user;`.

### 007_agents_sections.sql (new)
Existing `agents` rows are test data; dropping `instructions`/`tools` and their content is acceptable. Dropping a column also drops the CHECK constraints that reference only that column (`instructions` length/blank CHECK, `tools` cardinality CHECK), so no explicit DROP CONSTRAINT is needed for them. Run in one transaction.
```sql
BEGIN;
ALTER TABLE agents DROP COLUMN IF EXISTS instructions;
ALTER TABLE agents DROP COLUMN IF EXISTS tools;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS sections JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE agents ADD CONSTRAINT agents_sections_chk CHECK (
  CASE WHEN jsonb_typeof(sections) = 'array'
       THEN jsonb_array_length(sections) <= 8
       ELSE false END);
-- name rule relaxed to the UI regex (every old-valid name is still valid, so ADD succeeds on existing rows)
ALTER TABLE agents DROP CONSTRAINT IF EXISTS agents_name_check;
ALTER TABLE agents ADD CONSTRAINT agents_name_check CHECK (name ~ '^[a-z0-9-]+$');
COMMIT;
-- down: ALTER TABLE agents DROP CONSTRAINT agents_sections_chk, DROP COLUMN sections,
--       ADD COLUMN instructions TEXT NOT NULL DEFAULT '-', ADD COLUMN tools TEXT[] NOT NULL DEFAULT '{}';
--       (old content is not recoverable; old name CHECK restore optional)
```
Notes for dba: `cardinality()` is for SQL arrays, not JSONB, hence `jsonb_array_length`; the `CASE` avoids an error on non-array values so the CHECK fails cleanly. The auto-generated name of the inline name CHECK is `agents_name_check` (verify with `\d agents` before running; adjust the DROP if it differs). `description` stays `VARCHAR(1024)` with its existing btrim CHECK (multi-line needs no schema change). Unique index `ux_agents_user_name (user_id, name)` and `ix_agents_user_created` are kept; no new index (sections are never filtered on). JSONB is chosen over a child table because sections are one ordered unit read/written with the agent, never queried across agents, max 8 elements (position = array order). Per-element shape (type enum, unique type, body non-blank, <= 5000 chars, total <= 20000 chars, no lone surrogates) is enforced in zod only; JSONB itself rejects `\u0000`.

### 008_agents_grant_update.sql (new)
```sql
GRANT UPDATE ON agents TO app_user;
-- down: REVOKE UPDATE ON agents FROM app_user;
```
Required by `PUT /agents/:id`. Rendered SKILL.md is never stored.

## Encryption of finance data

`fixed_costs` and `extra_expenses` store name and amount as AES-256-GCM ciphertext (`name_enc`, `amount_enc`, key `DATA_ENCRYPTION_KEY`, bound to owner and column). Sums and chart grouping run in the app. Legacy plaintext rows are still readable; `npx tsx src/db/encryptFinance.ts` encrypts them. Category names, dates and days stay plaintext. Losing the key loses the data.

## Task board tables

`board_projects`, `board_columns`, `board_fields`, `board_cards` (migrations `020_board_tables.sql`, `021_board_grants.sql`) are specified in `board-design.md` section 4.
