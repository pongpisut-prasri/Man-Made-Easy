-- One Lyfta API key per user. api_key holds AES-256-GCM ciphertext ("v1.<iv>.<tag>.<data>"), never plaintext.
CREATE TABLE IF NOT EXISTS lyfta_user_mapping (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  api_key TEXT NOT NULL CHECK (char_length(api_key) BETWEEN 1 AND 2048),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- down (manual, destroys data): DROP TABLE lyfta_user_mapping;
