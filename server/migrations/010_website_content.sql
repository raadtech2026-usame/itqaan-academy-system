-- Public website (itqaanacademy.com) managed from the system.
-- Text content lives in app_settings (key 'website'); uploaded pictures live here so they survive
-- redeploys without a separate volume. Pictures are resized in the browser before upload.
CREATE TABLE website_media (
  id          SERIAL PRIMARY KEY,
  mime        VARCHAR(40)  NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  data        BYTEA        NOT NULL,
  bytes       INTEGER      NOT NULL CHECK (bytes > 0 AND bytes <= 5242880),
  width       INTEGER,
  height      INTEGER,
  name        VARCHAR(200) NOT NULL DEFAULT '',
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
