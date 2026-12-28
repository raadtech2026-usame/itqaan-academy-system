-- 015: student photos, and which part of the enrollment form an added question belongs to.
-- Never edit after deployment; add a new numbered file instead.

-- One picture per student, cropped square in the browser: a larger one for the profile and a small one
-- for lists. photo_key changes with every upload, so a picture's address can be cached for good.
CREATE TABLE student_photos (
  student_id  INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  photo_key   VARCHAR(32) NOT NULL,
  mime        VARCHAR(20) NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  photo       BYTEA       NOT NULL CHECK (octet_length(photo) <= 614400),
  thumb       BYTEA       NOT NULL CHECK (octet_length(thumb) <= 102400),
  updated_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE enrollment_fields
  ADD COLUMN section VARCHAR(20) NOT NULL DEFAULT 'other'
  CHECK (section IN ('child', 'pickup', 'learning', 'character', 'health', 'other', 'consent'));
