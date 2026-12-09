-- Requires role app_user to exist (created out-of-band with its password; never in repo).
GRANT SELECT, INSERT, UPDATE, DELETE ON board_projects, board_columns, board_fields, board_cards TO app_user;

-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON board_projects, board_columns, board_fields, board_cards FROM app_user;
