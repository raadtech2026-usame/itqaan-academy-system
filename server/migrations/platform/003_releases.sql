-- Every different build of the system that has run here, numbered in order. A new one is added by itself when the
-- server starts with code it has not seen (see release.ts), so nobody has to raise the number by hand.
CREATE TABLE releases (
  number      INTEGER PRIMARY KEY,
  build       CHAR(64) NOT NULL UNIQUE,
  released_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
