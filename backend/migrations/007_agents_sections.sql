-- agents v2: ordered sections replace instructions/tools. Runner wraps this file in a transaction.
-- Dropping the columns also drops their CHECKs (agents_instructions_check, agents_tools_check).
ALTER TABLE agents DROP COLUMN IF EXISTS instructions;
ALTER TABLE agents DROP COLUMN IF EXISTS tools;
ALTER TABLE agents ADD COLUMN IF NOT EXISTS sections JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE agents ADD CONSTRAINT agents_sections_chk CHECK (
  CASE WHEN jsonb_typeof(sections) = 'array'
       THEN jsonb_array_length(sections) <= 8
       ELSE false END);
ALTER TABLE agents DROP CONSTRAINT IF EXISTS agents_name_check;
ALTER TABLE agents ADD CONSTRAINT agents_name_check CHECK (name ~ '^[a-z0-9-]+$');

-- down (manual; old instructions/tools content is not recoverable):
--   ALTER TABLE agents DROP CONSTRAINT agents_sections_chk, DROP COLUMN sections,
--     ADD COLUMN instructions TEXT NOT NULL DEFAULT '-', ADD COLUMN tools TEXT[] NOT NULL DEFAULT '{}';
--   ALTER TABLE agents DROP CONSTRAINT agents_name_check;
--   ALTER TABLE agents ADD CONSTRAINT agents_name_check CHECK (name ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
