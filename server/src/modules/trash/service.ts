import type pg from 'pg'
import { many, one, type Queryable } from '../../db.js'
import { logActivity } from '../../lib/activity.js'
import { notFound } from '../../lib/errors.js'
import { PHONE_KEY_SQL } from '../guardians/service.js'

/**
 * Deleting a student or a family moves every row that belongs to them out of the live tables into
 * trash_rows, in one transaction. Nothing else in the system has to know about deleted students.
 * What belongs to them is read from the foreign keys (ON DELETE CASCADE), so a table added later is
 * included by itself. Rows are copied inside Postgres and never pass through JavaScript.
 */

export type TrashKind = 'student' | 'family'

export interface TrashSummary {
  students: { id: number; name: string; admissionNo: string; className: string | null }[]
  guardian: { id: number; name: string; phone: string }
  /** The parent has no other children, so the parent goes too. */
  guardianLeaves: boolean
  attendance: number
  hifdh: number
  invoices: number
  paid: number
  balance: number
}

interface ForeignKey { child: string; col: string; parent: string; parentCol: string; cascade: boolean; nullable: boolean }

const foreignKeys = (db: Queryable) =>
  many<ForeignKey>(
    `SELECT c.conrelid::regclass::text AS child, quote_ident(a.attname) AS col,
            c.confrelid::regclass::text AS parent, quote_ident(p.attname) AS "parentCol",
            c.confdeltype = 'c' AS cascade, NOT a.attnotnull AS nullable
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
       JOIN pg_attribute p ON p.attrelid = c.confrelid AND p.attnum = c.confkey[1]
      WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace AND cardinality(c.conkey) = 1`,
    [],
    db,
  )

/** The students a deletion covers: one child, or all children of a parent. */
export async function resolveTarget(db: Queryable, kind: TrashKind, id: number) {
  if (kind === 'student') {
    const s = await one<{ id: number; class_id: number | null; guardian_id: number }>('SELECT id, class_id, guardian_id FROM students WHERE id = $1', [id], db)
    if (!s) throw notFound('Student')
    return { guardianId: s.guardian_id, students: [s] }
  }
  if (!(await one('SELECT id FROM guardians WHERE id = $1', [id], db))) throw notFound('Parent')
  return { guardianId: id, students: await many<{ id: number; class_id: number | null }>('SELECT id, class_id FROM students WHERE guardian_id = $1', [id], db) }
}
export type Target = Awaited<ReturnType<typeof resolveTarget>>

export async function summarize(db: Queryable, t: Target): Promise<TrashSummary> {
  const ids = t.students.map((s) => s.id)
  const r = await one(
    `SELECT (SELECT json_build_object('id', id, 'name', full_name, 'phone', phone) FROM guardians WHERE id = $2) AS guardian,
            NOT EXISTS (SELECT 1 FROM students WHERE guardian_id = $2 AND id <> ALL($1::int[])) AS "guardianLeaves",
            (SELECT COALESCE(json_agg(json_build_object('id', s.id, 'name', s.full_name, 'admissionNo', s.admission_no, 'className', c.name) ORDER BY s.id), '[]')
               FROM students s LEFT JOIN classes c ON c.id = s.class_id WHERE s.id = ANY($1::int[])) AS students,
            (SELECT count(*)::int FROM attendance_records WHERE student_id = ANY($1::int[])) AS attendance,
            ((SELECT count(*) FROM hifdh_entries WHERE student_id = ANY($1::int[]))
              + (SELECT count(*) FROM hifdh_exams WHERE student_id = ANY($1::int[]))
              + (SELECT count(*) FROM hifdh_subac_results WHERE student_id = ANY($1::int[])))::int AS hifdh,
            (SELECT count(*)::int FROM invoices WHERE student_id = ANY($1::int[])) AS invoices,
            (SELECT COALESCE(sum(amount), 0) FROM payments WHERE student_id = ANY($1::int[])) AS paid,
            (SELECT COALESCE(sum(total - amount_paid), 0) FROM invoices WHERE student_id = ANY($1::int[]) AND status IN ('unpaid', 'partial')) AS balance`,
    [ids, t.guardianId],
    db,
  )
  return r as TrashSummary
}

/** Every row that a cascade from these students would remove: table → row addresses, parents first. */
async function collect(db: Queryable, studentIds: number[]) {
  const fks = (await foreignKeys(db)).filter((k) => k.cascade)
  const found = new Map<string, Set<string>>()
  const start = await many<{ ctid: string }>('SELECT ctid::text AS ctid FROM students WHERE id = ANY($1::int[]) FOR UPDATE', [studentIds], db)
  const queue: [string, string[]][] = [['students', start.map((r) => r.ctid)]]
  found.set('students', new Set(queue[0]![1]))
  while (queue.length) {
    const [parent, ctids] = queue.shift()!
    if (!ctids.length) continue
    for (const k of fks.filter((x) => x.parent === parent)) {
      const rows = await many<{ ctid: string }>(
        `SELECT ctid::text AS ctid FROM ${k.child} WHERE ${k.col} IN (SELECT ${k.parentCol} FROM ${parent} WHERE ctid = ANY($1::tid[])) FOR UPDATE`,
        [ctids],
        db,
      )
      const set = found.get(k.child) ?? new Set<string>()
      const fresh = rows.map((r) => r.ctid).filter((c) => !set.has(c))
      fresh.forEach((c) => set.add(c))
      if (set.size) found.set(k.child, set)
      if (fresh.length) queue.push([k.child, fresh])
    }
  }
  const ordered: string[] = []
  const left = new Set(found.keys())
  while (left.size) {
    const next = [...left].filter((t) => !fks.some((k) => k.child === t && k.parent !== t && left.has(k.parent)))
    if (!next.length) throw new Error('trash: tables refer to each other in a circle')
    next.forEach((t) => { ordered.push(t); left.delete(t) })
  }
  return ordered.map((table) => ({ table, ctids: [...found.get(table)!] }))
}

export async function moveToTrash(db: pg.PoolClient, kind: TrashKind, t: Target, userId: number) {
  // The parent is locked first: no child can be added to the family while it is being removed.
  await db.query('SELECT 1 FROM guardians WHERE id = $1 FOR UPDATE', [t.guardianId])
  const ids = t.students.map((s) => s.id)
  const parts = await collect(db, ids)
  const summary = await summarize(db, t)
  const label = kind === 'family' ? summary.guardian.name : summary.students[0]!.name
  const entry = await one<{ id: number }>(
    'INSERT INTO trash (kind, label, class_ids, summary, deleted_by) VALUES ($1,$2,$3,$4,$5) RETURNING id',
    [kind, label, [...new Set(t.students.map((s) => s.class_id).filter((c) => c !== null))], JSON.stringify(summary), userId],
    db,
  )
  // The parent is always kept with the child, in case the parent is gone by the time the child comes back.
  await db.query(`INSERT INTO trash_rows SELECT $1, 0, 'guardians', jsonb_agg(to_jsonb(g)) FROM guardians g WHERE id = $2`, [entry!.id, t.guardianId])
  let seq = 1
  for (const p of parts) {
    if (!p.ctids.length) continue
    await db.query(`INSERT INTO trash_rows SELECT $1, $2, $3, jsonb_agg(to_jsonb(x)) FROM ${p.table} x WHERE x.ctid = ANY($4::tid[])`, [entry!.id, seq++, p.table, p.ctids])
  }
  await db.query('DELETE FROM students WHERE id = ANY($1::int[])', [ids])
  await db.query('DELETE FROM guardians g WHERE g.id = $1 AND NOT EXISTS (SELECT 1 FROM students WHERE guardian_id = g.id)', [t.guardianId])
  await logActivity({ userId, action: `${kind}.delete`, entity: kind, entityId: kind === 'family' ? t.guardianId : ids[0], summary: `Deleted ${label}` }, db)
  return { id: entry!.id, label }
}

export async function restoreFromTrash(db: pg.PoolClient, id: number, userId: number) {
  const entry = await one<{ id: number; kind: TrashKind; label: string; summary: TrashSummary }>('SELECT * FROM trash WHERE id = $1 FOR UPDATE', [id], db)
  if (!entry) throw notFound('Deleted record')
  const fks = await foreignKeys(db)
  const parts = await many<{ seq: number; table: string | null }>('SELECT seq, to_regclass(table_name)::text AS table FROM trash_rows WHERE trash_id = $1 ORDER BY seq', [id], db)
  let guardianBack = false
  for (const p of parts) {
    if (!p.table) continue
    // Only columns that were saved and still exist; a column added since then gets its default.
    const cols = await many<{ name: string }>(
      `SELECT quote_ident(a.attname) AS name FROM pg_attribute a, trash_rows r
        WHERE r.trash_id = $1 AND r.seq = $2 AND a.attrelid = $3::regclass AND a.attnum > 0 AND NOT a.attisdropped
          AND a.attgenerated = '' AND r.rows->0 ? a.attname::text
        ORDER BY a.attnum`,
      [id, p.seq, p.table],
      db,
    )
    // What a row pointed to may be gone (a class, a user): then the link is left empty, or the row is dropped.
    const links = fks.filter((k) => k.child === p.table)
    const exists = (k: ForeignKey) => `EXISTS (SELECT 1 FROM ${k.parent} q WHERE q.${k.parentCol} = x.${k.col})`
    const value = (c: string) => {
      const k = links.find((l) => l.col === c && l.nullable)
      return k ? `CASE WHEN ${exists(k)} THEN x.${c} END` : `x.${c}`
    }
    const need = links.filter((k) => !k.nullable).map(exists)
    const r = await db.query(
      `INSERT INTO ${p.table} (${cols.map((c) => c.name).join(', ')})
       SELECT ${cols.map((c) => value(c.name)).join(', ')}
         FROM trash_rows r CROSS JOIN LATERAL jsonb_populate_recordset(NULL::${p.table}, r.rows) x
        WHERE r.trash_id = $1 AND r.seq = $2 ${need.map((n) => `AND ${n}`).join(' ')}
       ${p.table === 'guardians' ? 'ON CONFLICT (id) DO NOTHING' : ''}`,
      [id, p.seq],
    )
    if (p.table === 'guardians') guardianBack = (r.rowCount ?? 0) > 0
  }
  // The same parent was registered again meanwhile: the children join that record instead of a second one.
  if (guardianBack) {
    const twin = await one<{ id: number }>(
      `SELECT g.id FROM guardians g JOIN guardians me ON me.id = $1
        WHERE g.id <> me.id AND lower(g.full_name) = lower(me.full_name) AND ${PHONE_KEY_SQL('g.phone')} = ${PHONE_KEY_SQL('me.phone')} ORDER BY g.id LIMIT 1`,
      [entry.summary.guardian.id],
      db,
    )
    if (twin) {
      await db.query('UPDATE students SET guardian_id = $1 WHERE guardian_id = $2', [twin.id, entry.summary.guardian.id])
      await db.query('DELETE FROM guardians WHERE id = $1', [entry.summary.guardian.id])
    }
  }
  await db.query('DELETE FROM trash WHERE id = $1', [id])
  await logActivity({ userId, action: `${entry.kind}.restore`, entity: entry.kind, summary: `Restored ${entry.label}` }, db)
  const ids = entry.summary.students.map((s) => s.id)
  const noClass = await one<{ n: number }>('SELECT count(*)::int AS n FROM students WHERE id = ANY($1::int[]) AND class_id IS NULL', [ids], db)
  return { label: entry.label, studentIds: ids, withoutClass: noClass!.n }
}
