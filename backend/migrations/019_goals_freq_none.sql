-- To-do goals with no schedule: freq 'none' never resets (period is the constant 'none').
ALTER TABLE goals DROP CONSTRAINT IF EXISTS goals_freq_check;
ALTER TABLE goals ADD CONSTRAINT goals_freq_check CHECK (freq IN ('daily', 'weekly', 'monthly', 'none'));
