# Adding a new module

The system is split into domain modules. A new feature (Hifdh progress, exams, notifications,
and so on) is added **next to** the existing ones. Core code doesn't need to be rewritten.

The example below adds **`hifdh_progress`**: tracking each student's Qur'an memorisation.

## 1. Database: add a migration

Create `server/migrations/002_hifdh_progress.sql`. Migrations run in filename order, once each,
inside a transaction, when the app starts.

```sql
CREATE TABLE hifdh_progress (
  id           SERIAL PRIMARY KEY,
  student_id   INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  recorded_on  DATE    NOT NULL,
  surah_from   SMALLINT NOT NULL CHECK (surah_from BETWEEN 1 AND 114),
  ayah_from    SMALLINT NOT NULL,
  surah_to     SMALLINT NOT NULL CHECK (surah_to BETWEEN 1 AND 114),
  ayah_to      SMALLINT NOT NULL,
  kind         VARCHAR(10) NOT NULL CHECK (kind IN ('sabaq', 'sabqi', 'manzil')),
  grade        VARCHAR(10) CHECK (grade IN ('excellent', 'good', 'weak')),
  note         VARCHAR(255),
  recorded_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX hifdh_progress_student_idx ON hifdh_progress (student_id, recorded_on DESC);
```

Never edit a migration after it has been deployed. Add a new numbered file instead.

A table that belongs to a student needs `student_id … REFERENCES students(id) ON DELETE CASCADE`. Deleting a student
(`modules/trash`) follows those links, saves the rows and can put them back, so the new table is covered with no extra code.
Check it with `node server/test/trash.e2e.mjs <base url> <database url> <admin user> <password file>` (throwaway database only).

## 2. Permissions

Add the new permission strings to `shared/constants.ts`:

```ts
'hifdh.read',
'hifdh.write',
```

Admins already have `*`. To let the admin open the new area for teachers and managers on the
Staff page, add an area with its levels to `ACCESS_AREAS` in
`shared/constants.ts` (and the `perm.a.<key>` and `perm.a.<key>.<level>` labels in `web/src/lib/i18n.tsx`).
Every level must open something visible, and a permission belongs to one area only. If teachers should have it by default, add it to
`TEACHER_DEFAULT_PERMISSIONS`:

```ts
export const TEACHER_DEFAULT_PERMISSIONS = [..., 'hifdh.read', 'hifdh.write']
```

## 3. API: the module folder

Create `server/src/modules/hifdh/routes.ts`. Reuse the existing building blocks:

```ts
import { Router } from 'express'
import { z } from 'zod'
import { many, one } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { notFound } from '../../lib/errors.js'
import { isoDate, parseId } from '../../lib/validate.js'
import { requireAuth, requirePermission } from '../auth/middleware.js'
import { assertClassAccess } from '../auth/scope.js'

export const hifdhRouter = Router()
hifdhRouter.use(requireAuth, requirePermission('hifdh.read'))

hifdhRouter.get('/student/:id', async (req, res) => {
  const id = parseId(req.params.id)
  const s = await one('SELECT class_id FROM students WHERE id = $1', [id])
  if (!s) throw notFound('Student')
  await assertClassAccess(req.user!, s.class_id) // teachers: own classes only
  res.json(await many('SELECT * FROM hifdh_progress WHERE student_id = $1 ORDER BY recorded_on DESC', [id]))
})

// POST … requirePermission('hifdh.write'), zod schema, insert, logActivity(...)
```

Then register it in `server/src/modules/index.ts`:

```ts
{ name: 'hifdh', basePath: 'hifdh', router: hifdhRouter },
```

## 4. Web: page, navigation and translations

1. Create `web/src/pages/Hifdh.tsx`. Use `useApi`, `api` and the components in
   `components/ui.tsx`.
2. Add a lazy route in `web/src/App.tsx` behind a `<Guard permission="hifdh.read">`.
3. Add a navigation entry in the `NAV` registry in `web/src/components/Layout.tsx`, with
   `permission: 'hifdh.read'`. It only appears for roles that have that permission.
4. Add the Somali and English labels to `web/src/lib/i18n.tsx` (for example `'nav.hifdh'`).

## 5. Settings (optional)

If the module needs configuration, add a key with a zod schema and defaults to `settingsSchemas`
and `settingsDefaults` in `server/src/modules/settings/service.ts`. It then becomes readable and
writable through `GET/PUT /api/settings/<key>`.

## Conventions

- **Money:** use the `money` validator. Store amounts as `NUMERIC(12,2)` and do calculations in
  cents (see `shared/fees.ts`).
- **Dates:** use `todayISO()` from `server/src/lib/dates.ts`, which uses the Africa/Mogadishu
  timezone. Never use the server's local time.
- **Writes:** wrap multi-step writes in `tx()` and log them with `logActivity()`.
- **Teacher data:** always scope it with `classScope()` or `assertClassAccess()`.
