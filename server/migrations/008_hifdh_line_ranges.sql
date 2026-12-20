-- ITQAAN Kids System — daily quota as a range (e.g. 5–7 lines) instead of one number.
-- The existing column is the minimum; the new one is the maximum (NULL = same as the minimum).
-- Never edit after deployment; add a new numbered file instead.
ALTER TABLE hifdh_levels
  ADD COLUMN daily_lines_max SMALLINT,
  ADD CONSTRAINT hifdh_levels_range CHECK (daily_lines_max IS NULL OR daily_lines_max BETWEEN daily_lines AND 300);
ALTER TABLE hifdh_groups
  ADD COLUMN daily_lines_max SMALLINT,
  ADD CONSTRAINT hifdh_groups_range CHECK (daily_lines_max IS NULL OR (daily_lines IS NOT NULL AND daily_lines_max BETWEEN daily_lines AND 300));
ALTER TABLE student_hifdh_plans
  ADD COLUMN daily_target_max SMALLINT,
  ADD CONSTRAINT student_hifdh_plans_range CHECK (daily_target_max IS NULL OR (daily_target IS NOT NULL AND daily_target_max BETWEEN daily_target AND 300));
