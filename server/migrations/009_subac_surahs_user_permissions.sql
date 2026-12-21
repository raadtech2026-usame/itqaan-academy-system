-- ITQAAN Kids System — subac by surah range, and per-user permissions with a "manager" role.
-- Never edit after deployment; add a new numbered file instead.

-- Subac is now taken over surahs (e.g. An-Naas → Al-Fiil). juz_from / juz_to stay filled in
-- (worked out from the surahs) so older sessions and reports keep working.
ALTER TABLE hifdh_subac_sessions
  ADD COLUMN surah_from SMALLINT CHECK (surah_from IS NULL OR surah_from BETWEEN 1 AND 114),
  ADD COLUMN surah_to   SMALLINT CHECK (surah_to IS NULL OR surah_to BETWEEN 1 AND 114),
  ADD CONSTRAINT hifdh_subac_surahs_both CHECK ((surah_from IS NULL) = (surah_to IS NULL));

-- Roles: admin (everything), manager (only the pages ticked for them, all classes),
-- teacher (own classes; the default teacher pages unless the admin ticks others).
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin', 'manager', 'teacher'));

-- NULL = the role's default pages. A list = exactly these permissions.
ALTER TABLE users ADD COLUMN permissions TEXT[];
