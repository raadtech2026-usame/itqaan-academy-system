-- 014: a student may pay nothing (Free): tuition 0 is allowed. The reason is kept in override_reason.
ALTER TABLE student_fee_plans DROP CONSTRAINT student_fee_plans_tuition_amount_check;
ALTER TABLE student_fee_plans ADD CONSTRAINT student_fee_plans_tuition_amount_check CHECK (tuition_amount >= 0);
