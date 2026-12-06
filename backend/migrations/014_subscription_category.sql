-- Add the "Subscription" default category to users whose defaults were seeded before it existed.
-- New users get it from DEFAULTS in finance.service.ts. Skips users who already have that name or are at the 50 limit.
INSERT INTO expense_categories (id, user_id, name, color_key)
SELECT gen_random_uuid(), p.user_id, 'Subscription', 'c7'
  FROM finance_profiles p
 WHERE (SELECT count(*) FROM expense_categories c WHERE c.user_id = p.user_id) < 50
ON CONFLICT (user_id, lower(name)) DO NOTHING;
