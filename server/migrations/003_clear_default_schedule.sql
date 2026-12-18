-- Timetables are built per class by its teacher; remove the auto-seeded standard day
-- (only rows nobody has edited: updated_by IS NULL).
DELETE FROM schedule_slots WHERE updated_by IS NULL;
