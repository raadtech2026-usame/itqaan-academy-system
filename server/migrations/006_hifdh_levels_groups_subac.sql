-- ITQAAN Kids System — hifdh levels (mustawayaal), groups (qoobab) and subac (recitation test).
-- Never edit after deployment; add a new numbered file instead.

-- A level is a stretch of the Qur'an (real juz numbers, e.g. 4–6) with a daily quota and the weekdays
-- the children memorise on. The system works out how long the level takes from those numbers.
CREATE TABLE hifdh_levels (
  id           SERIAL PRIMARY KEY,
  name         VARCHAR(80)  NOT NULL,
  juz_from     SMALLINT     NOT NULL CHECK (juz_from BETWEEN 1 AND 30),
  juz_to       SMALLINT     NOT NULL CHECK (juz_to BETWEEN 1 AND 30),
  daily_lines  SMALLINT     NOT NULL CHECK (daily_lines BETWEEN 1 AND 300),
  days         SMALLINT[]   NOT NULL DEFAULT '{6,0,1,2}',
  notes        VARCHAR(255),
  sort_order   INTEGER      NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (juz_from <= juz_to),
  CHECK (cardinality(days) BETWEEN 1 AND 7)
);

-- A group (qoox) lives inside one class; the class teacher is its teacher.
-- daily_lines / days left NULL = use the level's. Set = this group's own timetable.
CREATE TABLE hifdh_groups (
  id           SERIAL PRIMARY KEY,
  class_id     INTEGER      NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  name         VARCHAR(80)  NOT NULL,
  level_id     INTEGER REFERENCES hifdh_levels(id) ON DELETE SET NULL,
  daily_lines  SMALLINT CHECK (daily_lines IS NULL OR daily_lines BETWEEN 1 AND 300),
  days         SMALLINT[] CHECK (days IS NULL OR cardinality(days) BETWEEN 1 AND 7),
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  UNIQUE (class_id, name)
);
CREATE INDEX hifdh_groups_class_idx ON hifdh_groups (class_id);

-- A student's plan may sit in a group, and may override level / quota / days personally
-- (a child with an individual timetable). expect_from / expect_lines = checkpoint taken when the
-- child moves to a new level, so "where they should be" is measured from there.
ALTER TABLE student_hifdh_plans
  ADD COLUMN group_id     INTEGER REFERENCES hifdh_groups(id) ON DELETE SET NULL,
  ADD COLUMN level_id     INTEGER REFERENCES hifdh_levels(id) ON DELETE SET NULL,
  ADD COLUMN days         SMALLINT[] CHECK (days IS NULL OR cardinality(days) BETWEEN 1 AND 7),
  ADD COLUMN expect_from  DATE,
  ADD COLUMN expect_lines INTEGER CHECK (expect_lines IS NULL OR expect_lines BETWEEN 0 AND 9000);
CREATE INDEX student_hifdh_plans_group_idx ON student_hifdh_plans (group_id);

-- Which level a child was on, and when (history).
CREATE TABLE hifdh_level_log (
  id              SERIAL PRIMARY KEY,
  student_id      INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  level_id        INTEGER REFERENCES hifdh_levels(id) ON DELETE SET NULL,
  level_name      VARCHAR(80),
  started_on      DATE    NOT NULL,
  lines_at_start  INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX hifdh_level_log_student_idx ON hifdh_level_log (student_id, started_on);

-- ───────────────────────── Subac (recitation test) ─────────────────────────
-- Children take turns reciting ayahs of the chosen juz; each mistake costs a point.
CREATE TABLE hifdh_subac_sessions (
  id           SERIAL PRIMARY KEY,
  class_id     INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  group_id     INTEGER REFERENCES hifdh_groups(id) ON DELETE SET NULL,
  session_date DATE    NOT NULL,
  juz_from     SMALLINT NOT NULL CHECK (juz_from BETWEEN 1 AND 30),
  juz_to       SMALLINT NOT NULL CHECK (juz_to BETWEEN 1 AND 30),
  base_points  SMALLINT NOT NULL DEFAULT 10 CHECK (base_points BETWEEN 1 AND 100),
  note         VARCHAR(255),
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (juz_from <= juz_to)
);
CREATE INDEX hifdh_subac_sessions_class_idx ON hifdh_subac_sessions (class_id, session_date DESC);

CREATE TABLE hifdh_subac_results (
  session_id  INTEGER NOT NULL REFERENCES hifdh_subac_sessions(id) ON DELETE CASCADE,
  student_id  INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  mistakes    SMALLINT NOT NULL DEFAULT 0 CHECK (mistakes BETWEEN 0 AND 100),
  PRIMARY KEY (session_id, student_id)
);
CREATE INDEX hifdh_subac_results_student_idx ON hifdh_subac_results (student_id);
