-- The hifdh module is for Qur'an classes only. There is no "pre-hifdh" level inside it:
-- beginner classes (Xanaano / Higgaad) get their own schedule and progress module later.
DELETE FROM hifdh_entries WHERE lesson_text IS NOT NULL;
ALTER TABLE hifdh_entries DROP COLUMN lesson_text;
ALTER TABLE student_hifdh_plans DROP COLUMN track;
