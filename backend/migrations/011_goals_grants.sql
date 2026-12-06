-- Requires role app_user to exist (created out-of-band with its password; never in repo).
GRANT SELECT, INSERT, UPDATE, DELETE ON goals, goal_steps TO app_user;

-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON goals, goal_steps FROM app_user;
