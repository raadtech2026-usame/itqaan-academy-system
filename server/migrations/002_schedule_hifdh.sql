-- ITQAAN Kids System — class timetables, hifdh (Qur'an memorisation) plans, daily entries and exams.
-- Never edit after deployment; add a new numbered file instead.

-- ───────────────────────── Class timetable (Jadwalka maalinlaha ah) ─────────────────────────
CREATE TABLE schedule_slots (
  id          SERIAL PRIMARY KEY,
  class_id    INTEGER      NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  start_time  TIME         NOT NULL,
  end_time    TIME         NOT NULL,
  title       VARCHAR(80)  NOT NULL,
  title_en    VARCHAR(80),
  kind        VARCHAR(10)  NOT NULL DEFAULT 'lesson'
                CHECK (kind IN ('lesson', 'hifdh', 'meal', 'rest', 'play', 'prayer', 'other')),
  note        VARCHAR(255),
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);
CREATE INDEX schedule_slots_class_idx ON schedule_slots (class_id, start_time);

-- Timetables start empty: each class teacher (or the admin) builds their own.

-- ───────────────────────── Hifdh plan (one per student) ─────────────────────────
-- track 'prehifdh' = Qaaidah / letters before memorisation starts; 'hifdh' = memorising.
-- start_lines = lines (sadar) already memorised when the plan started (new joiners / transfers).
-- daily_target = optional personal target (lines/day); NULL = use the academy pace table.
CREATE TABLE student_hifdh_plans (
  student_id    INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  track         VARCHAR(10) NOT NULL DEFAULT 'hifdh' CHECK (track IN ('prehifdh', 'hifdh')),
  start_date    DATE        NOT NULL,
  start_lines   INTEGER     NOT NULL DEFAULT 0 CHECK (start_lines BETWEEN 0 AND 9000),
  daily_target  SMALLINT CHECK (daily_target IS NULL OR daily_target BETWEEN 1 AND 300),
  notes         VARCHAR(500),
  updated_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────────────────── Daily hifdh entries ─────────────────────────
-- kind 'sabaq' = new memorisation (counts towards progress); 'murajaca' = review.
-- One row per student, per day, per kind. Pre-hifdh students use lesson_text instead of a range.
CREATE TABLE hifdh_entries (
  id            SERIAL PRIMARY KEY,
  student_id    INTEGER     NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  entry_date    DATE        NOT NULL,
  kind          VARCHAR(10) NOT NULL CHECK (kind IN ('sabaq', 'murajaca')),
  surah_from    SMALLINT CHECK (surah_from BETWEEN 1 AND 114),
  ayah_from     SMALLINT CHECK (ayah_from >= 1),
  surah_to      SMALLINT CHECK (surah_to BETWEEN 1 AND 114),
  ayah_to       SMALLINT CHECK (ayah_to >= 1),
  lines         SMALLINT    NOT NULL DEFAULT 0 CHECK (lines BETWEEN 0 AND 300),
  lesson_text   VARCHAR(200),
  result        VARCHAR(10) NOT NULL CHECK (result IN ('excellent', 'good', 'weak', 'not_done')),
  note          VARCHAR(255),
  recorded_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, entry_date, kind)
);
CREATE INDEX hifdh_entries_student_idx ON hifdh_entries (student_id, entry_date DESC);
CREATE INDEX hifdh_entries_date_idx ON hifdh_entries (entry_date);

-- ───────────────────────── Weekly exam & competition (Arbaco) ─────────────────────────
CREATE TABLE hifdh_exams (
  id           SERIAL PRIMARY KEY,
  student_id   INTEGER     NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  exam_date    DATE        NOT NULL,
  scope        VARCHAR(200),
  score        SMALLINT    NOT NULL CHECK (score BETWEEN 0 AND 100),
  note         VARCHAR(255),
  recorded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, exam_date)
);
CREATE INDEX hifdh_exams_date_idx ON hifdh_exams (exam_date);
