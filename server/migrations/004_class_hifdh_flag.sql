-- Only Qur'an classes use the hifdh (memorisation) module. Xanaano (KG) and Higgaad classes
-- get their own timetables later and stay out of the Qur'an section.
ALTER TABLE classes ADD COLUMN hifdh_enabled BOOLEAN NOT NULL DEFAULT TRUE;
UPDATE classes SET hifdh_enabled = FALSE WHERE name IN ('Xannaano (KG)', 'Fasalka 1aad');
