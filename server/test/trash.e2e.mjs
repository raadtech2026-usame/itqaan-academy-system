// Deleting, restoring, moving and fee corrections, against a throwaway database.
// node server/test/trash.e2e.mjs <base url> <database url> <admin user> <admin password file>
import { readFileSync } from 'node:fs'
import pg from 'pg'
const [B, DB, USER, PWF] = process.argv.slice(2), PW = readFileSync(PWF, 'utf8').trim()
if (!/test/.test(new URL(DB).pathname)) throw new Error('Only for a database with "test" in its name')
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? 'PASS ' : 'FAIL ', m) }
const client = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(B + '/api' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'itqaan', cookie }, body: body ? JSON.stringify(body) : undefined })
  for (const c of r.headers.getSetCookie()) cookie = c.split(';')[0]
  const t = await r.text(); let data = null; try { data = JSON.parse(t) } catch {} return { status: r.status, data } } }
const db = new pg.Client(DB); await db.connect()
const A = client(); let l = await A('POST', '/auth/login', { username: USER, password: PW }); if (l.status !== 200) throw new Error('login ' + l.status)
// every row of every table that deleting may touch
const TABLES = ['guardians', 'students', 'student_fee_plans', 'invoices', 'invoice_items', 'payments', 'attendance_records', 'student_hifdh_plans', 'hifdh_entries', 'hifdh_exams', 'hifdh_level_log', 'hifdh_subac_sessions', 'hifdh_subac_results', 'student_photos']
const snap = async () => { const o = {}; for (const t of TABLES) o[t] = (await db.query(`SELECT to_jsonb(x)::text AS r FROM ${t} x ORDER BY 1`)).rows.map((x) => x.r); return o }
const same = (a, b) => { const d = TABLES.filter((t) => JSON.stringify(a[t]) !== JSON.stringify(b[t])); if (d.length) console.log('   differs:', d.join()); return !d.length }
const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)

const cls = async (name) => (await db.query('INSERT INTO classes (name) VALUES ($1) ON CONFLICT (lower(name)) DO UPDATE SET name = excluded.name RETURNING id', [name])).rows[0].id
const c1 = await cls('T-Aasaas'), c2 = await cls('T-Labaad')
const kid = (name, phone, classId = c1, extra = {}) => ({ student: { fullName: name, gender: 'male', classId, guardianName: 'Um ' + phone, guardianPhone: phone, consentInfoAccurate: true, consentNotifyChanges: true, consentDataUse: true, notes: 'Qoraal "gaar" ah', temperament: ['calm'] }, feePlan: { tuitionAmount: 12.5 }, registrationFee: 5, payment: { amount: 7.25, method: 'cash' }, ...extra })
const enroll = async (...a) => { const r = await A('POST', '/students/enroll', kid(...a)); if (r.status !== 201) throw new Error(JSON.stringify(r.data)); return r.data.student }
const a1 = await enroll('Cali Maxamed', '615000101'), a2 = await enroll('Caasha Maxamed', '615000101', c2), b1 = await enroll('Bile Xasan', '615000202')
for (const s of [a1, a2, b1]) {
  await db.query(`INSERT INTO attendance_records (student_id, class_id, attendance_date, status) SELECT $1, $2, $3::date - g, 'present' FROM generate_series(0, 4) g`, [s.id, s.class_id, today])
  await db.query(`INSERT INTO hifdh_level_log (student_id, level_name, started_on) VALUES ($1, 'Mustawa', $2)`, [s.id, today])
}
const pic = (n) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n, 7)]).toString('base64')
if ((await A('PUT', `/photos/${a1.id}`, { photo: pic(9000), thumb: pic(900) })).status !== 200) throw new Error('photo')
const ses = (await db.query('INSERT INTO hifdh_subac_sessions (class_id, session_date, juz_from, juz_to) VALUES ($1, $2, 1, 1) RETURNING id', [c1, today])).rows[0].id
await db.query('INSERT INTO hifdh_subac_results (session_id, student_id, mistakes) VALUES ($1,$2,2),($1,$3,1)', [ses, a1.id, b1.id])
const seen = async () => JSON.stringify(await Promise.all(['/students?status=all', '/guardians', '/fees/invoices?pageSize=200', '/fees/payments', '/fees/summary', '/dashboard/summary', `/attendance/sheet?classId=${c1}&date=${today}`, '/reports/balances', '/reports/roster', '/reports/health', `/reports/overview?from=${today}&to=${today}`, `/reports/payments?from=${today}&to=${today}`, `/reports/attendance?from=${today}&to=${today}`].map(async (p) => { const r = await A('GET', p); if (r.status !== 200) throw new Error(p + ' ' + r.status + JSON.stringify(r.data)); if (r.data?.activity) r.data.activity = null /* who did what: the administrator's log keeps the name */; return [p, r.data] })))

// 1. one child
const s0 = await snap()
let p = await A('GET', `/trash/preview?kind=student&id=${a1.id}`)
ok(p.status === 200 && p.data.paid === 7.25 && p.data.balance === 10.25 && p.data.attendance === 5 && p.data.invoices === 1 && !p.data.guardianLeaves && p.data.allowed, 'the preview says what goes with the child')
const pay0 = (await A('GET', '/fees/summary')).data
ok((await A('POST', '/trash', { kind: 'student', id: a1.id })).status === 201, 'delete a student')
const s1 = await snap(), pay1 = (await A('GET', '/fees/summary')).data
ok(!JSON.stringify(s1).includes(`"student_id": ${a1.id},`) && !(await seen()).includes('Cali Maxamed'), 'no table and no page knows the student any more')
ok(pay0.collected - pay1.collected === 7.25 && pay0.expected - pay1.expected === 17.5, 'the accounts drop by exactly their money')
ok((await A('GET', `/students/${a1.id}`)).status === 404 && s1.guardians.length === s0.guardians.length, 'the page is gone; the parent stays, with the other child')
let list = (await A('GET', '/trash')).data; ok(list.length === 1 && list[0].label === 'Cali Maxamed' && list[0].deleted_by_name, 'it is in the list of deleted ones')
ok((await A('POST', `/trash/${list[0].id}/restore`)).status === 200 && same(s0, await snap()), 'restored: every row is exactly as it was')
ok((await A('GET', '/trash')).data.length === 0 && (await A('POST', `/trash/${list[0].id}/restore`)).status === 404, 'and cannot be restored twice')
// 2. last child takes the parent along
p = await A('GET', `/trash/preview?kind=student&id=${b1.id}`); ok(p.data.guardianLeaves, 'the preview warns about an only child')
await A('POST', '/trash', { kind: 'student', id: b1.id }); ok((await A('GET', `/guardians/${b1.guardian_id}`)).status === 404, 'the parent of an only child goes too')
list = (await A('GET', '/trash')).data; await A('POST', `/trash/${list[0].id}/restore`); ok(same(s0, await snap()), 'and both come back')
// 3. a whole family, after one child was deleted on its own
await A('POST', '/trash', { kind: 'student', id: a2.id }); await A('POST', '/trash', { kind: 'family', id: a1.guardian_id })
ok(!(await seen()).includes('Maxamed'), 'delete a parent with the children')
list = (await A('GET', '/trash')).data; ok(list.length === 2 && list[0].kind === 'family', 'both deletions are listed')
await A('POST', `/trash/${list[1].id}/restore`); await A('POST', `/trash/${list[0].id}/restore`); ok(same(s0, await snap()), 'restored in any order, everything is as it was')
// 4. things that changed meanwhile
await A('POST', '/trash', { kind: 'student', id: b1.id })
const b2 = await enroll('Bile Labaad', '615000202'); await db.query('UPDATE students SET class_id = $1 WHERE class_id = $2 AND id <> $3', [c2, c1, 0]); await db.query('DELETE FROM classes WHERE id = $1', [c1])
list = (await A('GET', '/trash')).data; let r = await A('POST', `/trash/${list[0].id}/restore`)
const back = (await A('GET', `/students/${b1.id}`)).data
ok(r.status === 200 && r.data.withoutClass === 1 && back.class_id === null && back.guardian_id === b2.guardian_id && back.invoices.length === 1, 'a class that is gone is left empty; a parent registered again is not doubled')
// 5. out of the family
r = await A('POST', `/students/${a2.id}/family`, { guardianId: b2.guardian_id }); ok(r.status === 200 && (await A('GET', `/students/${a2.id}`)).data.guardian_phone === '615000202', 'move a child to another parent')
r = await A('POST', `/students/${a2.id}/family`, { guardian: { fullName: 'Um Caasha', relation: 'Hooyo', phone: '615000202' } })
ok(r.status === 200 && r.data.guardianId !== b2.guardian_id && (await A('GET', `/students/${b2.id}`)).data.guardian_name === 'Um 615000202', 'or to a new one, even with the same phone, without touching the old one')
ok((await A('POST', `/students/${a2.id}/family`, { guardianId: r.data.guardianId })).status === 409, 'not to the parent they already have')
// 6. parent
await db.query("UPDATE guardians SET notes = 'Muhiim' WHERE id = $1", [b2.guardian_id])
r = await A('PUT', `/guardians/${b2.guardian_id}`, { fullName: 'Um Bile', relation: 'Hooyo', phone: '615000203', phoneAlt: null, address: null })
ok(r.status === 200 && r.data.notes === 'Muhiim' && (await A('GET', `/students/${b1.id}`)).data.guardian_name === 'Um Bile', 'editing a parent reaches the children and loses no notes')
// 7. money
const e = (await A('GET', `/fees/plans/${a1.id}/editor`)).data; ok(e.plan.tuitionAmount === 12.5 && e.invoice.total === 17.5, 'the fee editor sees the plan and the open invoice')
const plan = { ...e.plan, tuitionAmount: 20, discountType: 'none' }
r = await A('PUT', `/fees/plans/${a1.id}`, plan); let inv = async () => (await A('GET', `/students/${a1.id}`)).data.invoices[0]
ok(r.status === 200 && (await inv()).total === 17.5, 'a new fee alone leaves the invoice')
r = await A('PUT', `/fees/plans/${a1.id}`, { ...plan, updateInvoice: true }); let i = await inv(), d = (await A('GET', `/fees/invoices/${i.id}`)).data
ok(r.status === 200 && i.total === 25 && i.balance === 17.75 && i.status === 'partial' && d.items.reduce((s, x) => s + x.amount, 0) === 25 && d.items.some((x) => x.item_type === 'registration'), 'with the invoice: new total, registration fee kept, items add up')
r = await A('PUT', `/fees/plans/${a1.id}`, { ...plan, tuitionAmount: 1, updateInvoice: true }); ok(r.status === 400 && (await inv()).total === 25 && (await A('GET', `/fees/plans/${a1.id}`)).data.tuitionAmount === 20, 'never below what was paid, and nothing half saved')
const pid = d.payments[0].id, fixp = (amount) => A('PUT', `/fees/payments/${pid}`, { amount, method: 'evc_plus', reference: 'X1', paidOn: today })
ok((await fixp(25)).status === 200 && (await inv()).status === 'paid', 'correct a payment'); ok((await fixp(25.01)).status === 400 && (await inv()).amount_paid === 25, 'not above the invoice')
ok((await A('DELETE', `/fees/payments/${pid}`)).status === 200 && (await inv()).status === 'unpaid' && (await inv()).amount_paid === 0, 'delete a payment: the invoice is owed again')
// 7b. free students
const f1 = await A('POST', '/students/enroll', { ...kid('Faarax Bilaash', '615000404', c2), feePlan: { tuitionAmount: 0, overrideReason: 'Agoon' }, registrationFee: 0, payment: undefined })
ok(f1.status === 201 && f1.data.invoice === null && f1.data.breakdown.total === 0 && (await A('GET', `/fees/plans/${f1.data.student.id}`)).data.overrideReason === 'Agoon', 'tuition 0 enrolls a free student, with the reason and without an invoice')
ok((await A('POST', '/students/enroll', { ...kid('Aan Lacag', '615000405', c2), feePlan: { tuitionAmount: null } })).status === 400, 'an empty tuition is refused, not taken as free')
const f2 = await A('POST', '/students/enroll', { ...kid('Faadumo Bilaash', '615000406', c2), feePlan: { tuitionAmount: 0 }, payment: undefined }); ok(f2.data.invoice.total === 5 && (await A('GET', `/fees/invoices/${f2.data.invoice.id}`)).data.items.length === 1, 'a free student can still owe the registration fee')
const fl = (q) => A('GET', '/students?status=all&' + q).then((r) => r.data); ok((await fl('fee=free')).rows.every((x) => x.monthly_fee === 0) && (await fl('fee=free')).total === 2 && (await fl('fee=paying')).total + 2 === (await fl('')).total, 'the list shows the free ones, or the paying ones')
ok((await A('POST', '/fees/invoices/generate', { period: '2027-03' })).status === 200 && (await A('GET', `/students/${f1.data.student.id}`)).data.invoices.length === 0 && (await A('GET', '/fees/summary?period=2027-03')).data.uninvoicedStudents === 0, 'monthly invoices skip free students, and nobody is reported missing')
r = await A('PUT', `/fees/plans/${b2.id}`, { tuitionAmount: 0, overrideReason: 'Qaraabo', updateInvoice: true }); i = (await A('GET', `/students/${b2.id}`)).data.invoices.find((x) => x.period === '2027-03'); d = (await A('GET', `/fees/invoices/${i.id}`)).data
ok(r.status === 200 && i.status === 'void' && d.void_reason === 'Free: Qaraabo' && d.items.length === 1, 'made free: the open invoice is cancelled and says why')
r = await A('PUT', `/fees/plans/${f1.data.student.id}`, { tuitionAmount: 9 }); ok(r.status === 200 && (await A('POST', '/fees/invoices', { studentId: f1.data.student.id })).data.total === 9 && (await A('GET', `/fees/plans/${f1.data.student.id}`)).data.overrideReason === null, 'and back to paying')
await db.query("DELETE FROM invoices WHERE period = '2027-03'")

// 8. who may
const mk = async (username, role, permissions, classIds) => { const s = await A('POST', '/staff', { fullName: username, position: 'other', login: { enabled: true, username, password: 'Tijaabo2026x', role, permissions, classIds } }); if (s.status >= 300) console.log(JSON.stringify(s.data)); await db.query('UPDATE users SET must_change_password = false WHERE username = $1', [username]); const c = client(); await c('POST', '/auth/login', { username, password: 'Tijaabo2026x' }); return c }
const T = await mk('t.reader', 'teacher', ['students.read'], []), M = await mk('t.desk', 'manager', ['students.read', 'students.write'], [])
ok((await T('GET', '/trash')).status === 403 && (await T('POST', '/trash', { kind: 'student', id: a1.id })).status === 403, 'who may only read cannot delete')
p = await M('GET', `/trash/preview?kind=student&id=${b2.id}`); ok(p.status === 200 && p.data.paid === null && p.data.allowed === false && (await M('POST', '/trash', { kind: 'student', id: b2.id })).status === 403, 'without fees: no amounts shown, and nobody with payments can be deleted')
ok((await M('POST', '/trash', { kind: 'student', id: a1.id })).status === 201, 'a student without payments can be')
list = (await M('GET', '/trash')).data; ok((await M('DELETE', `/trash/${list[0].id}`)).status === 403 && (await A('DELETE', `/trash/${list[0].id}`)).status === 200 && (await db.query('SELECT count(*)::int n FROM trash_rows')).rows[0].n === 0, 'only the administrator deletes for good')
const W = await mk('t.own', 'teacher', ['students.read', 'students.write'], []); ok((await W('GET', `/trash/preview?kind=student&id=${b2.id}`)).status === 403 && (await W('POST', '/trash', { kind: 'family', id: b2.guardian_id })).status === 403, 'a teacher cannot delete outside their classes')
await db.end(); console.log(bad ? `${bad}/${n} FAILED` : `ALL ${n} PASSED`); process.exit(bad ? 1 : 0)
