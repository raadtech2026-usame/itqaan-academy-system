-- ITQAAN Kids System — core schema (auth, classes, students, fees, attendance, settings)
-- Each migration runs once inside a transaction; see server/src/migrate.ts.

-- ───────────────────────── Users (admins & teachers / Macalimiin) ─────────────────────────
CREATE TABLE users (
  id                    SERIAL PRIMARY KEY,
  username              VARCHAR(50)  NOT NULL,
  password_hash         TEXT         NOT NULL,
  full_name             VARCHAR(120) NOT NULL,
  role                  VARCHAR(20)  NOT NULL CHECK (role IN ('admin', 'teacher')),
  phone                 VARCHAR(30),
  specialty             VARCHAR(120),
  is_active             BOOLEAN      NOT NULL DEFAULT TRUE,
  must_change_password  BOOLEAN      NOT NULL DEFAULT FALSE,
  token_version         INTEGER      NOT NULL DEFAULT 0,
  last_login_at         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_lower_uniq ON users (lower(username));

-- ───────────────────────── Classes / Halaqas / Groups ─────────────────────────
CREATE TABLE classes (
  id               SERIAL PRIMARY KEY,
  name             VARCHAR(80)  NOT NULL,
  level            VARCHAR(120),
  age_range        VARCHAR(40),
  room             VARCHAR(40),
  capacity         INTEGER CHECK (capacity IS NULL OR capacity > 0),
  default_tuition  NUMERIC(12,2) CHECK (default_tuition IS NULL OR default_tuition >= 0),
  is_active        BOOLEAN      NOT NULL DEFAULT TRUE,
  sort_order       INTEGER      NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX classes_name_lower_uniq ON classes (lower(name));

CREATE TABLE class_teachers (
  class_id    INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id  INTEGER NOT NULL REFERENCES users(id)   ON DELETE CASCADE,
  PRIMARY KEY (class_id, teacher_id)
);
CREATE INDEX class_teachers_teacher_idx ON class_teachers (teacher_id);

-- ───────────────────────── Students / Children ─────────────────────────
CREATE SEQUENCE admission_no_seq START 1;

CREATE TABLE students (
  id                  SERIAL PRIMARY KEY,
  admission_no        VARCHAR(30)  NOT NULL UNIQUE,
  full_name           VARCHAR(150) NOT NULL,
  gender              VARCHAR(10)  NOT NULL CHECK (gender IN ('male', 'female')),
  date_of_birth       DATE,
  class_id            INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  enrollment_date     DATE         NOT NULL,
  status              VARCHAR(20)  NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'inactive', 'graduated', 'withdrawn')),
  guardian_name       VARCHAR(150) NOT NULL,
  guardian_relation   VARCHAR(40),
  guardian_phone      VARCHAR(30)  NOT NULL,
  guardian_phone_alt  VARCHAR(30),
  address             VARCHAR(255),
  medical_notes       TEXT,
  notes               TEXT,
  custom_fields       JSONB        NOT NULL DEFAULT '{}'::jsonb,
  is_demo             BOOLEAN      NOT NULL DEFAULT FALSE,
  created_by          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX students_class_idx  ON students (class_id);
CREATE INDEX students_status_idx ON students (status);
CREATE INDEX students_name_idx   ON students (lower(full_name));

-- ───────────────────────── Fee plans (per student) ─────────────────────────
CREATE TABLE student_fee_plans (
  student_id       INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  billing_cycle    VARCHAR(10)   NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'term')),
  tuition_amount   NUMERIC(12,2) NOT NULL CHECK (tuition_amount > 0),
  bus_enabled      BOOLEAN       NOT NULL DEFAULT FALSE,
  bus_amount       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (bus_amount >= 0),
  food_enabled     BOOLEAN       NOT NULL DEFAULT FALSE,
  food_amount      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (food_amount >= 0),
  discount_type    VARCHAR(10)   NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'amount', 'percent')),
  discount_value   NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  discount_reason  VARCHAR(200),
  override_total   NUMERIC(12,2) CHECK (override_total IS NULL OR override_total >= 0),
  override_reason  VARCHAR(200),
  total_amount     NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  updated_by       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

-- ───────────────────────── Invoices, items, payments ─────────────────────────
CREATE SEQUENCE invoice_no_seq START 1;
CREATE SEQUENCE receipt_no_seq START 1;

CREATE TABLE invoices (
  id           SERIAL PRIMARY KEY,
  invoice_no   VARCHAR(30)   NOT NULL UNIQUE,
  student_id   INTEGER       NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  period       VARCHAR(10)   NOT NULL,
  issue_date   DATE          NOT NULL,
  due_date     DATE,
  subtotal     NUMERIC(12,2) NOT NULL CHECK (subtotal >= 0),
  discount     NUMERIC(12,2) NOT NULL DEFAULT 0,
  total        NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  amount_paid  NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  status       VARCHAR(10)   NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid', 'partial', 'paid', 'void')),
  notes        TEXT,
  void_reason  VARCHAR(200),
  created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
-- One live (non-void) invoice per student per billing period.
CREATE UNIQUE INDEX invoices_student_period_live_uniq ON invoices (student_id, period) WHERE status <> 'void';
CREATE INDEX invoices_period_idx ON invoices (period);
CREATE INDEX invoices_status_idx ON invoices (status);

CREATE TABLE invoice_items (
  id           SERIAL PRIMARY KEY,
  invoice_id   INTEGER       NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  item_type    VARCHAR(20)   NOT NULL CHECK (item_type IN ('tuition', 'bus', 'food', 'discount', 'adjustment', 'other')),
  description  VARCHAR(200),
  amount       NUMERIC(12,2) NOT NULL
);
CREATE INDEX invoice_items_invoice_idx ON invoice_items (invoice_id);

CREATE TABLE payments (
  id           SERIAL PRIMARY KEY,
  receipt_no   VARCHAR(30)   NOT NULL UNIQUE,
  invoice_id   INTEGER       NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  student_id   INTEGER       NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  amount       NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method       VARCHAR(20)   NOT NULL CHECK (method IN ('cash', 'evc_plus', 'edahab', 'zaad', 'bank', 'other')),
  reference    VARCHAR(100),
  paid_on      DATE          NOT NULL,
  notes        TEXT,
  received_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);
CREATE INDEX payments_paid_on_idx ON payments (paid_on);

-- ───────────────────────── Attendance (Xaadirinta) ─────────────────────────
CREATE TABLE attendance_records (
  id               SERIAL PRIMARY KEY,
  student_id       INTEGER     NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  class_id         INTEGER REFERENCES classes(id) ON DELETE SET NULL,
  attendance_date  DATE        NOT NULL,
  status           VARCHAR(10) NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
  note             VARCHAR(255),
  marked_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, attendance_date)
);
CREATE INDEX attendance_date_idx       ON attendance_records (attendance_date);
CREATE INDEX attendance_class_date_idx ON attendance_records (class_id, attendance_date);

-- ───────────────────────── Settings & configurable enrollment form ─────────────────────────
CREATE TABLE app_settings (
  key         VARCHAR(60) PRIMARY KEY,
  value       JSONB       NOT NULL,
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE enrollment_fields (
  id           SERIAL PRIMARY KEY,
  field_key    VARCHAR(50)  NOT NULL UNIQUE,
  label_so     VARCHAR(120) NOT NULL,
  label_en     VARCHAR(120) NOT NULL,
  field_type   VARCHAR(20)  NOT NULL CHECK (field_type IN ('text', 'textarea', 'number', 'date', 'select', 'checkbox', 'phone')),
  options      JSONB        NOT NULL DEFAULT '[]'::jsonb,
  is_required  BOOLEAN      NOT NULL DEFAULT FALSE,
  is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
  sort_order   INTEGER      NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- ───────────────────────── Activity log (audit trail) ─────────────────────────
CREATE TABLE activity_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      VARCHAR(60)  NOT NULL,
  entity      VARCHAR(40)  NOT NULL,
  entity_id   INTEGER,
  summary     VARCHAR(255),
  details     JSONB,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE INDEX activity_log_created_idx ON activity_log (created_at DESC);
