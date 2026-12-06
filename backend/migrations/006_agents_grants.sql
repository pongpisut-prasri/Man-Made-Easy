-- Requires role app_user to exist (created out-of-band with its password; never in repo).
-- No UPDATE: agents have no edit endpoint (delete + create).
GRANT SELECT, INSERT, DELETE ON agents TO app_user;

-- down: REVOKE SELECT, INSERT, DELETE ON agents FROM app_user;
