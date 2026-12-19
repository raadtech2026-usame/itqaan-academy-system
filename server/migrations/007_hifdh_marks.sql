-- ITQAAN Kids System — marks: exam parts (weekly competition sheet) and subac slot (morning / afternoon).
-- Never edit after deployment; add a new numbered file instead.

-- The Wednesday exam is made of parts (Tafsiir, Magacyada Alle, …); score = their sum.
ALTER TABLE hifdh_exams ADD COLUMN parts JSONB;

-- Two subacs a day: morning ('am') and afternoon ('pm'), 5 marks each by default.
ALTER TABLE hifdh_subac_sessions
  ADD COLUMN slot VARCHAR(2) NOT NULL DEFAULT 'am' CHECK (slot IN ('am', 'pm')),
  ALTER COLUMN base_points SET DEFAULT 5;
