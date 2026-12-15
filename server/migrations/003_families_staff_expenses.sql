-- 003: families (siblings share one parent record), staff & salaries, expenses & payroll.
-- Also removes demo data and the "education level" enrollment field.

-- ───────────── Remove demo data & retired fields ─────────────
DELETE FROM students WHERE is_demo;
ALTER TABLE students DROP COLUMN is_demo;
ALTER TABLE students DROP COLUMN education_level;
DELETE FROM enrollment_fields WHERE field_key IN ('previous_school', 'blood_group');
UPDATE students SET custom_fields = custom_fields - 'previous_school' - 'blood_group';

-- ───────────── Guardians / families (Waalidiinta) ─────────────
-- One parent record, many children. The guardian_* columns on students are a
-- read-only snapshot kept in sync by triggers, so every existing query stays correct.
CREATE TABLE guardians (
  id          SERIAL PRIMARY KEY,
  full_name   VARCHAR(150) NOT NULL,
  relation    VARCHAR(40),
  phone       VARCHAR(30)  NOT NULL,
  phone_alt   VARCHAR(30),
  address     VARCHAR(255),
  notes       TEXT,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX guardians_phone_key_idx ON guardians (right(regexp_replace(phone, '\D', '', 'g'), 9));
CREATE INDEX guardians_name_idx ON guardians (lower(full_name));

-- Backfill: one guardian per distinct phone number (siblings already share it).
INSERT INTO guardians (full_name, relation, phone, phone_alt, address)
SELECT DISTINCT ON (right(regexp_replace(guardian_phone, '\D', '', 'g'), 9))
       guardian_name, guardian_relation, guardian_phone, guardian_phone_alt, address
  FROM students
 ORDER BY right(regexp_replace(guardian_phone, '\D', '', 'g'), 9), id;

ALTER TABLE students ADD COLUMN guardian_id INTEGER REFERENCES guardians(id) ON DELETE RESTRICT;
UPDATE students s SET guardian_id = g.id
  FROM guardians g
 WHERE right(regexp_replace(g.phone, '\D', '', 'g'), 9) = right(regexp_replace(s.guardian_phone, '\D', '', 'g'), 9);
ALTER TABLE students ALTER COLUMN guardian_id SET NOT NULL;
CREATE INDEX students_guardian_idx ON students (guardian_id);

-- Student snapshot ← guardian (on insert / when the link changes).
CREATE FUNCTION fill_guardian_snapshot() RETURNS trigger AS $$
BEGIN
  SELECT g.full_name, g.relation, g.phone, g.phone_alt, g.address
    INTO NEW.guardian_name, NEW.guardian_relation, NEW.guardian_phone, NEW.guardian_phone_alt, NEW.address
    FROM guardians g WHERE g.id = NEW.guardian_id;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER students_guardian_snapshot
  BEFORE INSERT OR UPDATE OF guardian_id, guardian_name, guardian_relation, guardian_phone, guardian_phone_alt, address
  ON students FOR EACH ROW EXECUTE FUNCTION fill_guardian_snapshot();

-- Guardian edits propagate to every sibling.
CREATE FUNCTION sync_guardian_to_students() RETURNS trigger AS $$
BEGIN
  UPDATE students SET guardian_id = NEW.id, updated_at = now() WHERE guardian_id = NEW.id;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER guardians_sync_students
  AFTER UPDATE ON guardians FOR EACH ROW EXECUTE FUNCTION sync_guardian_to_students();

-- ───────────── Staff (Shaqaalaha) — every employee, with or without a login ─────────────
CREATE TABLE staff (
  id              SERIAL PRIMARY KEY,
  full_name       VARCHAR(120)  NOT NULL,
  position        VARCHAR(20)   NOT NULL
                    CHECK (position IN ('teacher', 'admin', 'assistant', 'cook', 'driver', 'cleaner', 'guard', 'other')),
  phone           VARCHAR(30),
  monthly_salary  NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (monthly_salary >= 0),
  start_date      DATE,
  is_active       BOOLEAN       NOT NULL DEFAULT TRUE,
  notes           TEXT,
  user_id         INTEGER UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- Every existing login account becomes a staff member (salary to be filled in).
INSERT INTO staff (full_name, position, phone, is_active, user_id, notes)
SELECT full_name, CASE WHEN role = 'admin' THEN 'admin' ELSE 'teacher' END, phone, is_active, id, specialty
  FROM users;

-- ───────────── Expenses (Qarashaadka) & payroll ─────────────
CREATE SEQUENCE expense_no_seq START 1;

CREATE TABLE expenses (
  id             SERIAL PRIMARY KEY,
  expense_no     VARCHAR(30)   NOT NULL UNIQUE,
  expense_date   DATE          NOT NULL,
  category       VARCHAR(20)   NOT NULL
                   CHECK (category IN ('salary', 'rent', 'utilities', 'food', 'transport', 'supplies', 'maintenance', 'other')),
  description    VARCHAR(255),
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method         VARCHAR(20)   NOT NULL DEFAULT 'cash'
                   CHECK (method IN ('cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other')),
  reference      VARCHAR(100),
  -- Salary expenses: who and which month; base + bonus − deduction = amount.
  staff_id       INTEGER REFERENCES staff(id) ON DELETE RESTRICT,
  salary_period  VARCHAR(7)    CHECK (salary_period IS NULL OR salary_period ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  base_salary    NUMERIC(12,2) CHECK (base_salary IS NULL OR base_salary >= 0),
  bonus          NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (bonus >= 0),
  deduction      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (deduction >= 0),
  status         VARCHAR(10)   NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'void')),
  void_reason    VARCHAR(200),
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CHECK (category <> 'salary' OR (staff_id IS NOT NULL AND salary_period IS NOT NULL AND base_salary IS NOT NULL))
);
-- A staff member is paid at most once per month (void it to redo).
CREATE UNIQUE INDEX expenses_salary_once_uniq ON expenses (staff_id, salary_period) WHERE category = 'salary' AND status = 'posted';
CREATE INDEX expenses_date_idx ON expenses (expense_date);
CREATE INDEX expenses_category_idx ON expenses (category);
