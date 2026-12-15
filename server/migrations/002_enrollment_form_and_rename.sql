-- Matches the academy's paper enrollment form (Foomka Diiwaangelinta), sections 1–7,
-- and renames the school to "Itqaan Academy".

-- 2. Qofka cunuga keena (person who brings / collects the child)
ALTER TABLE students ADD COLUMN pickup_name             VARCHAR(150);
ALTER TABLE students ADD COLUMN pickup_relation         VARCHAR(60);
ALTER TABLE students ADD COLUMN pickup_phone            VARCHAR(30);
ALTER TABLE students ADD COLUMN emergency_contact_name  VARCHAR(150);
ALTER TABLE students ADD COLUMN emergency_contact_phone VARCHAR(30);

-- 3. Xogta barashada cunuga (learning background)
ALTER TABLE students ADD COLUMN education_level  VARCHAR(150);
ALTER TABLE students ADD COLUMN quran_level      VARCHAR(150);
ALTER TABLE students ADD COLUMN current_surahs   VARCHAR(255);
ALTER TABLE students ADD COLUMN can_read_quran   BOOLEAN;

-- 4. Dabeecadda iyo baadiyaha cunuga (character & behaviour)
ALTER TABLE students ADD COLUMN temperament  TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE students ADD COLUMN likes        TEXT;
ALTER TABLE students ADD COLUMN dislikes     TEXT;

-- 5. Caafimaad iyo daryeel (health & care) — medical_notes already holds "Xanuun gaar ah"
ALTER TABLE students ADD COLUMN regular_medication  TEXT;
ALTER TABLE students ADD COLUMN things_to_avoid     TEXT;
ALTER TABLE students ADD COLUMN allergies           TEXT;

-- 7. Xaqiijinta waalidka (parent confirmation & consent)
ALTER TABLE students ADD COLUMN consent_info_accurate  BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN consent_notify_changes BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN consent_data_use       BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN consent_media          BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE students ADD COLUMN signed_by              VARCHAR(150);
ALTER TABLE students ADD COLUMN signed_on              DATE;

-- Move values from the earlier example custom fields into the new columns, then retire those fields.
UPDATE students SET
  pickup_name   = COALESCE(pickup_name, NULLIF(custom_fields->>'pickup_person', '')),
  quran_level   = COALESCE(quran_level, NULLIF(custom_fields->>'quran_level', '')),
  consent_media = COALESCE((custom_fields->>'photo_consent')::boolean, consent_media),
  custom_fields = custom_fields - 'pickup_person' - 'quran_level' - 'photo_consent';
DELETE FROM enrollment_fields WHERE field_key IN ('pickup_person', 'quran_level', 'photo_consent');

-- Rename the school.
UPDATE app_settings
   SET value = jsonb_set(jsonb_set(value, '{name}', '"Itqaan Academy"'), '{tagline}', '"Barashada Qur''aanka & Tarbiyada Carruurta"')
 WHERE key = 'school' AND value->>'name' ILIKE 'ITQAAN Kids%';
