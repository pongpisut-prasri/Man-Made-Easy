-- Ciphertext columns for money data (AES-256-GCM, app side). Plaintext columns stay for legacy rows until
-- `src/db/encryptFinance.ts` has run; new writes leave them NULL.
ALTER TABLE fixed_costs ADD COLUMN name_enc TEXT, ADD COLUMN amount_enc TEXT,
  ALTER COLUMN name DROP NOT NULL, ALTER COLUMN amount DROP NOT NULL,
  ADD CONSTRAINT ck_fixed_costs_name CHECK (name IS NOT NULL OR name_enc IS NOT NULL),
  ADD CONSTRAINT ck_fixed_costs_amount CHECK (amount IS NOT NULL OR amount_enc IS NOT NULL);
ALTER TABLE extra_expenses ADD COLUMN name_enc TEXT, ADD COLUMN amount_enc TEXT,
  ALTER COLUMN name DROP NOT NULL, ALTER COLUMN amount DROP NOT NULL,
  ADD CONSTRAINT ck_extra_expenses_name CHECK (name IS NOT NULL OR name_enc IS NOT NULL),
  ADD CONSTRAINT ck_extra_expenses_amount CHECK (amount IS NOT NULL OR amount_enc IS NOT NULL);

-- down: only safe before any encrypted row exists.
