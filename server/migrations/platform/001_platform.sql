-- The owner's own database: which schools exist and how they look. No school data is ever stored here.
CREATE TABLE owners (
  id                    SERIAL PRIMARY KEY,
  username              VARCHAR(50)  NOT NULL,
  password_hash         TEXT         NOT NULL,
  must_change_password  BOOLEAN      NOT NULL DEFAULT TRUE,
  token_version         INTEGER      NOT NULL DEFAULT 0,
  last_login_at         TIMESTAMPTZ,
  created_at            TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX owners_username_lower_uniq ON owners (lower(username));

CREATE TABLE schools (
  code          VARCHAR(20)  PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9]{2,19}$'),
  name          VARCHAR(120) NOT NULL,
  -- creating: its database is being made. active / paused: open or closed by the owner.
  status        VARCHAR(10)  NOT NULL DEFAULT 'creating' CHECK (status IN ('creating', 'active', 'paused')),
  modules       TEXT[]       NOT NULL,
  color         CHAR(7),
  accent        CHAR(7),
  logo          BYTEA,
  logo_mime     VARCHAR(40),
  logo_version  INTEGER      NOT NULL DEFAULT 0,
  contact_name  VARCHAR(120) NOT NULL DEFAULT '',
  contact_phone VARCHAR(40)  NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE owner_log (
  id         SERIAL PRIMARY KEY,
  owner_id   INTEGER REFERENCES owners(id) ON DELETE SET NULL,
  action     VARCHAR(60)  NOT NULL,
  school     VARCHAR(20),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);
