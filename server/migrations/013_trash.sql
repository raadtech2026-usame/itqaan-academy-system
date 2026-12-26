-- 013: deleted students and families (La tirtiray / draft).
-- Deleting takes the rows out of every table, so no list, report or total can still count them.
-- They are kept here exactly as they were, and are put back when restored. See modules/trash.
CREATE TABLE trash (
  id          SERIAL PRIMARY KEY,
  kind        VARCHAR(10)  NOT NULL CHECK (kind IN ('student', 'family')),
  label       VARCHAR(150) NOT NULL,
  class_ids   INTEGER[]    NOT NULL DEFAULT '{}',
  summary     JSONB        NOT NULL,
  deleted_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  deleted_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- One line per table, parents before children (seq).
CREATE TABLE trash_rows (
  trash_id    INTEGER NOT NULL REFERENCES trash(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL,
  table_name  TEXT    NOT NULL,
  rows        JSONB   NOT NULL,
  PRIMARY KEY (trash_id, seq)
);
