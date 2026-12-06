-- Requires role app_user to exist (created out-of-band with its password; never in repo).
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, auth_identities, refresh_tokens TO app_user;

-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON users, auth_identities, refresh_tokens FROM app_user; REVOKE USAGE ON SCHEMA public FROM app_user;
