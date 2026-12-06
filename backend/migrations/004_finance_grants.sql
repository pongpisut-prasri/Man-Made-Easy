-- Requires role app_user to exist (created out-of-band with its password; never in repo).
GRANT SELECT, INSERT, UPDATE, DELETE ON expense_categories, fixed_costs, extra_expenses, finance_profiles TO app_user;

-- down: REVOKE SELECT, INSERT, UPDATE, DELETE ON expense_categories, fixed_costs, extra_expenses, finance_profiles FROM app_user;
