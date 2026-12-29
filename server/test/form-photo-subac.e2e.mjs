// The school's own enrollment form, student photos and the ways to take the subac, against a throwaway database.
// node server/test/form-photo-subac.e2e.mjs <base url> <database url> <admin user> <admin password file>
import { readFileSync } from 'node:fs'
import pg from 'pg'
const [B, DB, USER, PWF] = process.argv.slice(2), PW = readFileSync(PWF, 'utf8').trim()
if (!/test/.test(new URL(DB).pathname)) throw new Error('Only for a database with "test" in its name')
let n = 0, bad = 0; const ok = (c, m, x) => { n++; if (!c) bad++; console.log(c ? 'PASS ' : 'FAIL ', m, c || x === undefined ? '' : JSON.stringify(x)) }
const client = () => { let cookie = ''; return async (method, path, body) => {
  const r = await fetch(B + '/api' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'itqaan', cookie }, body: body ? JSON.stringify(body) : undefined })
  for (const c of r.headers.getSetCookie()) cookie = c.split(';')[0]
  const b = Buffer.from(await r.arrayBuffer()); let data = b; try { data = JSON.parse(b) } catch {} if (data?.error) data.error.fields ??= data.error.details?.fields ?? {}; return { status: r.status, data, headers: r.headers } } }
const db = new pg.Client(DB); await db.connect()
const A = client(); if ((await A('POST', '/auth/login', { username: USER, password: PW })).status !== 200) throw new Error('login')
const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10)
const cls = async (name) => (await db.query('INSERT INTO classes (name, hifdh_enabled) VALUES ($1, true) RETURNING id', [name])).rows[0].id
const c1 = await cls('F-Kow ' + Date.now()), c2 = await cls('F-Laba ' + Date.now())
let phone = 615300000
const kid = (extra = {}, top = {}) => ({ student: { fullName: 'Arday Foom', gender: 'male', classId: c1, guardianName: 'Waalid Foom', guardianPhone: String(++phone), consentInfoAccurate: true, consentNotifyChanges: true, consentDataUse: true, ...extra }, feePlan: { tuitionAmount: 10 }, ...top })
const enroll = (e, t) => A('POST', '/students/enroll', kid(e, t))
const form = (hidden, fields) => A('PUT', '/settings/enrollment', { hidden, fields })
const row = async (id) => (await db.query('SELECT * FROM students WHERE id = $1', [id])).rows[0]
/** What the edit window sends: the whole form as the page shows it. */
const editBody = (s, p = {}) => ({ fullName: s.full_name, gender: s.gender, classId: s.class_id, dateOfBirth: s.date_of_birth, guardianId: s.guardian_id, guardianName: s.guardian_name, guardianRelation: s.guardian_relation, guardianPhone: s.guardian_phone, guardianPhoneAlt: s.guardian_phone_alt, address: s.address, likes: s.likes, medicalNotes: s.medical_notes, notes: s.notes, customFields: s.custom_fields, consentInfoAccurate: s.consent_info_accurate, consentNotifyChanges: s.consent_notify_changes, consentDataUse: s.consent_data_use, ...p })
const JPG = (k, b = 7) => 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(k, b)]).toString('base64')

// 1. the form as it was
await form([], {})
let app = (await A('GET', '/settings/app')).data
ok(app.hiddenSections.length === 0 && app.fieldModes.address === 'optional' && app.fieldModes.consentDataUse === 'required', 'untouched, the form asks what it always asked')
ok((await enroll({ consentDataUse: false })).data.error?.fields?.['student.consentDataUse'], 'the confirmation is still needed')
const first = await enroll({ address: 'Madiino', dateOfBirth: '2018-02-03', likes: 'Kubad', medicalNotes: 'Neef', guardianRelation: 'Aabe', guardianPhoneAlt: '615999999' }); ok(first.status === 201, 'a normal enrollment works', first.data)
const s1 = first.data.student.id
// 2. required
ok((await form([], { dateOfBirth: 'required', likes: 'required', canReadQuran: 'required', temperament: 'required' })).status === 200, 'make questions required')
let r = await enroll(); ok(r.status === 400 && ['dateOfBirth', 'likes', 'canReadQuran', 'temperament'].every((k) => r.data.error.fields['student.' + k]) && Object.keys(r.data.error.fields).length === 4, 'exactly those are asked for', r.data)
ok((await enroll({ dateOfBirth: '2019-01-01', likes: 'Buug', canReadQuran: false, temperament: ['calm'] })).status === 201, 'answered ("no" is an answer), it is accepted')
let d1 = (await A('GET', `/students/${s1}`)).data
ok((await A('PUT', `/students/${s1}`, editBody(d1, { fullName: 'Arday Cusub' }))).status === 200, 'a child from before can be edited without the new answers')
ok((await A('PUT', `/students/${s1}`, editBody(d1, { likes: '' }))).data.error?.fields?.['student.likes'], 'but a required answer cannot be erased')
ok((await form([], { consentMedia: 'required' })).status === 200 && (await A('GET', '/settings/app')).data.fieldModes.consentMedia === 'optional', 'pictures of the child can always be refused')
ok((await form([], { fullName: 'off' })).status === 400, 'the name cannot be taken off')
// 3. off
await form([], { address: 'off', likes: 'off', guardianRelation: 'off', guardianPhoneAlt: 'off', consentDataUse: 'off', dateOfBirth: 'off' })
r = await enroll({ consentDataUse: false, likes: 'lama weydiin', address: 'lama weydiin' }); const off = r.data.student && (await row(r.data.student.id))
ok(r.status === 201 && off.likes === null && !off.address, 'questions taken off are neither needed nor saved', r.data)
await A('PUT', `/students/${s1}`, editBody(d1, { likes: '', address: '', guardianRelation: '', guardianPhoneAlt: '', dateOfBirth: null, consentDataUse: false }))
let q1 = await row(s1); ok(q1.likes === 'Kubad' && q1.address === 'Madiino' && q1.guardian_relation === 'Aabe' && q1.guardian_phone_alt === '615999999' && q1.date_of_birth === '2018-02-03' || (q1.date_of_birth && q1.likes === 'Kubad' && q1.address === 'Madiino' && q1.guardian_relation === 'Aabe' && q1.guardian_phone_alt && q1.consent_data_use), 'what they held for older children stays', q1)
r = await enroll({ guardianId: d1.guardian_id, guardianName: d1.guardian_name, guardianPhone: d1.guardian_phone })
q1 = await row(s1); ok(r.status === 201 && q1.guardian_relation === 'Aabe' && q1.guardian_phone_alt && q1.address === 'Madiino', 'a new brother or sister does not erase the parent’s details')
ok((await A('PUT', '/settings/enrollment', { hidden: ['pickup'] })).data.fields.likes === 'off', 'an older phone app cannot wipe the choices')
await form([], { quranLevel: 'off', currentSurahs: 'off', canReadQuran: 'off' }); ok((await A('GET', '/settings/app')).data.hiddenSections.join() === 'learning', 'a part with nothing left is not shown')
// 4. the school's own questions
await form([], {})
const F = (b) => A('POST', '/settings/enrollment-fields', b)
const f1 = (await F({ labelSo: 'Dugsigii hore?', fieldType: 'text', isRequired: true, section: 'learning' })).data, f2 = (await F({ labelSo: 'Dugsigii hore?', fieldType: 'select', options: ['A', 'B'], section: 'child' })).data
ok(f1.field_key === 'q_dugsigii_hore' && f2.field_key === 'q_dugsigii_hore_2' && f1.label_en === 'Dugsigii hore?' && f2.sort_order > f1.sort_order, 'add questions with just the text', [f1, f2])
ok((await enroll()).data.error?.fields?.[`student.customFields.${f1.field_key}`], 'a required one must be answered')
const own = await enroll({ customFields: { [f1.field_key]: 'Nuur', [f2.field_key]: 'B' } }); ok(own.status === 201 && (await row(own.data.student.id)).custom_fields[f2.field_key] === 'B', 'and is saved')
ok((await A('PUT', `/students/${s1}`, editBody((await A('GET', `/students/${s1}`)).data, { fullName: 'Arday Saddex' }))).status === 200, 'it does not block editing a child from before')
await A('PUT', `/settings/enrollment-fields/${f1.id}`, { labelSo: f1.label_so, fieldType: 'text', isActive: false }); let o = (await A('GET', `/students/${own.data.student.id}`)).data
ok((await enroll()).status === 201 && (await A('PUT', `/students/${o.id}`, editBody(o, { customFields: { [f2.field_key]: 'A' } }))).status === 200, 'switched off it is not asked')
let of = (await row(o.id)).custom_fields; ok(of[f1.field_key] === 'Nuur' && of[f2.field_key] === 'A', 'and the earlier answer is kept', of)
ok((await db.query('SELECT section, is_active FROM enrollment_fields WHERE id = $1', [f1.id])).rows[0].section === 'learning', 'an edit keeps its part')
await form(['learning'], {}); await A('PUT', `/settings/enrollment-fields/${f1.id}`, { labelSo: f1.label_so, fieldType: 'text', isRequired: true }); ok((await enroll()).status === 201, 'a question in a part that is off is not asked')
await A('DELETE', `/settings/enrollment-fields/${f1.id}`); ok((await F({ labelSo: 'Dugsigii hore?', fieldType: 'text' })).data.field_key === 'q_dugsigii_hore_3', 'a deleted question’s answers are never shown under a new one')
await db.query("DELETE FROM enrollment_fields WHERE field_key LIKE 'q\\_%'")
// 5. photos
await form([], { photo: 'required' })
ok((await enroll()).data.error?.fields?.['student.photo'], 'a photo can be required')
const withPic = await enroll({}, { photo: { photo: JPG(5000), thumb: JPG(500) } }), p1 = withPic.data.student?.id
let keys = (await A('GET', '/photos')).data; ok(withPic.status === 201 && keys[p1], 'enroll with a photo', withPic.data)
let img = await A('GET', `/photos/${p1}/${keys[p1]}?size=thumb`); ok(img.status === 200 && img.data.length === 504 && img.headers.get('content-type') === 'image/jpeg' && /^private/.test(img.headers.get('cache-control')), 'the small one for lists; kept only in this browser')
ok((await A('GET', `/photos/${p1}/${keys[p1]}?size=photo`)).data.length === 5004, 'the large one for the profile')
await form([], {}); ok((await A('PUT', `/photos/${s1}`, { photo: JPG(6000), thumb: JPG(600) })).status === 200, 'add one to a child already registered')
const k1 = (await A('GET', '/photos')).data[s1]; await A('PUT', `/photos/${s1}`, { photo: JPG(6001, 8), thumb: JPG(601, 8) }); const k2 = (await A('GET', '/photos')).data[s1]
ok(k1 !== k2 && (await A('GET', `/photos/${s1}/${k1}`)).status === 404 && (await A('GET', `/photos/${s1}/${k2}`)).data.length === 605, 'a new picture replaces the old one')
ok((await A('PUT', `/photos/${s1}`, { photo: 'data:image/jpeg;base64,' + Buffer.from('<svg onload=x>').toString('base64'), thumb: JPG(5) })).status === 400 && (await A('PUT', `/photos/${s1}`, { photo: JPG(620000), thumb: JPG(5) })).status === 400, 'only real pictures of a sensible size')
const X = client(); ok((await X('GET', '/photos')).status === 401 && (await X('GET', `/photos/${s1}/${k2}`)).status === 401, 'closed without sign-in')
const mk = async (role, perms, classIds) => { const u = role[0] + Date.now() + Math.floor(Math.random() * 999); await db.query('INSERT INTO users (username, password_hash, full_name, role, permissions, must_change_password) SELECT $1, password_hash, $1, $2, $3, false FROM users WHERE username = $4', [u, role, perms, USER]); const id = (await db.query('SELECT id FROM users WHERE username = $1', [u])).rows[0].id; for (const c of classIds) await db.query('INSERT INTO class_teachers (class_id, teacher_id) VALUES ($1,$2)', [c, id]); const c = client(); if ((await c('POST', '/auth/login', { username: u, password: PW })).status !== 200) throw new Error('login ' + u); return c }
const T = await mk('teacher', null, [c2]), T1 = await mk('teacher', null, [c1]), M = await mk('manager', ['expenses.read'], [])
ok(!Object.keys((await T('GET', '/photos')).data).length && (await T('GET', `/photos/${s1}/${k2}`)).status === 403 && (await T1('GET', `/photos/${s1}/${k2}`)).status === 200, 'a teacher sees only the pictures of their own classes')
ok((await M('GET', '/photos')).status === 403 && (await T1('PUT', `/photos/${s1}`, { photo: JPG(5), thumb: JPG(5) })).status === 403, 'no access without students; no changing without permission')
ok((await A('DELETE', `/photos/${s1}`)).status === 204 && !(await A('GET', '/photos')).data[s1], 'remove a photo')
// 6. subac
const mode = async (m) => (await A('PUT', '/settings/subac', { mode: m })).status
const cfg = async () => (await A('GET', '/hifdh/config')).data
await db.query("DELETE FROM app_settings WHERE key = 'subac'"); ok((await cfg()).subacMode === 'two', 'morning and afternoon apart, unless the school chooses otherwise')
const sub = (slot, mistakes) => ({ slot, surahFrom: 114, surahTo: 105, mistakes })
ok((await A('PUT', '/hifdh/sheet', { classId: c1, date: today, records: [{ studentId: s1, subacs: [sub('am', 1), sub('pm', 2)] }] })).status === 200, 'both saved at once')
const sheet = async (id) => (await A('GET', `/hifdh/sheet?classId=${c1}&date=${today}`)).data.students.find((x) => x.studentId === id).subac
let sh = await sheet(s1); ok(sh.am.mistakes === 1 && sh.pm.mistakes === 2, 'each in its own place', sh)
ok((await A('PUT', '/hifdh/sheet', { classId: c1, date: today, records: [{ studentId: s1, subacs: [sub('am', 0)] }] })).status === 400, 'not twice')
ok((await A('PUT', '/hifdh/sheet', { classId: c1, date: today, records: [{ studentId: p1, subac: sub('am', 0) }] })).status === 200, 'an older phone app still saves one')
// Counted on whatever day it is: this child memorises every day.
for (const id of [s1, p1]) await db.query("INSERT INTO student_hifdh_plans (student_id, start_date, start_lines, days) VALUES ($1, $2, 0, '{0,1,2,3,4,5,6}') ON CONFLICT (student_id) DO UPDATE SET days = EXCLUDED.days", [id, today])
const wk = async (id) => (await A('GET', `/hifdh/student/${id}/week?date=${today}`)).data
const w0 = await wk(s1), v0 = await wk(p1); ok(w0.twoSubacs && w0.dayMax === 25 * 7 && w0.grand === 7, 'the weekly card counts 25 a day', w0)
ok(await mode('one') === 200 && (await cfg()).subacMode === 'one', 'choose one subac a day')
const w1 = await wk(s1), v1 = await wk(p1); ok(v1.twoSubacs === false && v1.dayMax === 20 * 7 && v1.grand === v0.grand && w1.twoSubacs && w1.grand === w0.grand, 'then 20 a day; a week that had both keeps its marks')
ok(await mode('choice') === 200 && await mode('saddex') === 400, 'or let the teacher pick; nothing else')
ok((await T1('PUT', '/settings/subac', { mode: 'one' })).status === 403, 'a teacher cannot change it')
// 7. the grade comes from where the child stopped, for the lesson and the revision, and nobody can set it
const put = (id, rec) => A('PUT', '/hifdh/sheet', { classId: c1, date: today, records: [{ studentId: id, ...rec }] })
const at = (a, b, x, y, more = {}) => ({ surahFrom: a, ayahFrom: b, surahTo: x, ayahTo: y, ...more })
const saved = async (id) => Object.fromEntries((await db.query('SELECT kind, result, lines FROM hifdh_entries WHERE student_id = $1 AND entry_date = $2', [id, today])).rows.map((x) => [x.kind, x]))
const pace = (await A('GET', `/hifdh/sheet?classId=${c1}&date=${today}`)).data.students.find((x) => x.studentId === s1).progress.pace
const should = (l) => (l < pace.min ? 'weak' : l > pace.max ? 'excellent' : 'good')
const seen = new Set(); let right = true, tries = []
for (const e of [at(114, 1, 114, 2), at(114, 1, 114, 6), at(114, 1, 113, 5), at(114, 1, 112, 4), at(114, 1, 105, 5)]) for (const kind of ['sabaq', 'murajaca']) {
  const x = await put(s1, { [kind]: e }), v = (await saved(s1))[kind]; tries.push([kind, v?.lines, v?.result]); right &&= x.status === 200 && v.result === should(v.lines); if (v) seen.add(kind + v.result) }
ok(right && seen.size === 6, 'weak, good and excellent all come from the lines, in both', tries)
await put(s1, { sabaq: at(114, 1, 114, 2, { result: 'excellent' }), murajaca: at(114, 1, 105, 5, { result: 'weak' }) })
let g = await saved(s1); ok(g.sabaq.result === 'weak' && g.murajaca.result === 'excellent', 'a grade sent by hand is ignored', g)
ok((await put(s1, { murajaca: { result: 'good', quick: true } })).status === 400, 'a revision needs its ayahs')
ok((await put(s1, { murajaca: { result: 'not_done' } })).status === 200 && (await saved(s1)).murajaca.result === 'not_done', '"not done" can still be said')
ok((await put(s1, { sabaq: null, murajaca: null })).status === 200 && !(await saved(s1)).sabaq, 'and it can be cleared')
await mode('two'); await db.end()
console.log(bad ? `${bad} of ${n} FAILED` : `ALL ${n} PASSED`); process.exit(bad ? 1 : 0)
