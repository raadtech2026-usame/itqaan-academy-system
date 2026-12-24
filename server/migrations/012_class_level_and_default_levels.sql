-- A whole class can follow one level. A group's own level, and a child's own level, still win over it.
ALTER TABLE classes ADD COLUMN hifdh_level_id INTEGER REFERENCES hifdh_levels(id) ON DELETE SET NULL;

-- The 12 rows of the academy's paper "Jadwalka Xifdinta Qur'aanka", as ready-made levels.
-- The paper counts juz in the order the child memorises them (juz 1 = Amma = juz 30 of the Qur'an), so they
-- are turned into real juz numbers with the school's own order. A level a school already has with the same
-- juz and lines is not added again, and nothing that exists is changed.
INSERT INTO hifdh_levels (name, juz_from, juz_to, daily_lines, daily_lines_max, sort_order)
SELECT 'Mustawaha ' || p.n || 'aad', q.lo, q.hi, p.min_lines, p.max_lines, p.n - 1
  FROM (VALUES (1, 1, 1, 3, 5), (2, 2, 2, 7, 10), (3, 3, 3, 10, 12), (4, 4, 4, 12, 14), (5, 5, 5, 15, 15), (6, 6, 6, 15, 17),
               (7, 7, 7, 18, 20), (8, 8, 8, 20, 22), (9, 9, 9, 23, 25), (10, 10, 10, 25, 30), (11, 11, 20, 30, 30), (12, 21, 30, 40, 45)
       ) AS p (n, seq_from, seq_to, min_lines, max_lines)
 CROSS JOIN LATERAL (SELECT COALESCE((SELECT value->>'juzOrder' FROM app_settings WHERE key = 'hifdh'), 'desc') AS juz_order) o
 CROSS JOIN LATERAL (SELECT CASE WHEN o.juz_order <> 'amma_first' THEN 31 - p.seq_to WHEN p.seq_from = 1 THEN 30 ELSE p.seq_from - 1 END AS lo,
                            CASE WHEN o.juz_order <> 'amma_first' THEN 31 - p.seq_from WHEN p.seq_from = 1 THEN 30 ELSE p.seq_to - 1 END AS hi) q
 WHERE NOT EXISTS (SELECT 1 FROM hifdh_levels l
                    WHERE l.juz_from = q.lo AND l.juz_to = q.hi AND l.daily_lines = p.min_lines AND COALESCE(l.daily_lines_max, l.daily_lines) = p.max_lines)
 ORDER BY p.n;
