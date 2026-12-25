-- The first school is looked after from the owner's panel like the others. It starts exactly as it is:
-- every part on, open, and no colours or logo of its own (= the built-in look). Its database stays where it was.
INSERT INTO schools (code, name, status, modules)
VALUES ('itqaan', 'Itqaan Academy', 'active', '{attendance,hifdh,schedule,finance,transport,meals,website}')
ON CONFLICT (code) DO NOTHING;
