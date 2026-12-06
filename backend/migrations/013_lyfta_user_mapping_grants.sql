-- Requires role app_user to exist (created out-of-band with its password; never in repo).
GRANT SELECT, INSERT, UPDATE, DELETE ON lyfta_user_mapping TO app_user;

-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON lyfta_user_mapping FROM app_user;
