import { readFileSync } from 'node:fs'
import jwt from 'jsonwebtoken'
import pg from 'pg'
const env = Object.fromEntries(readFileSync(process.argv[2], 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]))
const ownerPw = readFileSync(process.argv[3], 'utf8').trim(), SECRET = 'test-only-secret-test-only-secret-1234', B = 'http://localhost:4100/api'
function client() { const jar = {}; const f = async (m, path, body, raw) => {
  const r = await fetch(B + path, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'itqaan', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...raw?.headers }, body: raw?.body ?? (body ? JSON.stringify(body) : undefined) })
  for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v }
  const t = Buffer.from(await r.arrayBuffer()); let data; try { data = JSON.parse(t) } catch { data = t } return { status: r.status, data, headers: r.headers } }; f.jar = jar; return f }
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) bad++; console.log(c ? 'PASS ' : 'FAIL ', m) }
const old = (sub, tv) => jwt.sign({ tv }, SECRET, { subject: String(sub), expiresIn: '1h' })

const I = client(); const il = await I('POST', '/auth/login', { username: env.ADMIN_USERNAME || 'admin', password: env.ADMIN_PASSWORD })
ok(il.status === 200 && il.data.user.permissions[0] === '*', 'Itqaan: same username and password still sign in')
const O2 = client(); O2.jar.itq_session = old(il.data.user.id, jwt.decode(I.jar.itq_session).tv)
ok(!('sch' in jwt.decode(I.jar.itq_session)) && (await O2('GET', '/students')).status === 200, 'Itqaan: a session from the old version keeps working')
const iStudents = (await I('GET', '/students')).data, iSettings = (await I('GET', '/settings/app')).data
ok(iSettings.school.name === 'Itqaan Academy' && iSettings.brand.color === null && iSettings.brand.logo === null && iSettings.modules.length === 7, 'Itqaan: same name, look and all parts')

const P = client()
ok((await P('GET', '/platform/schools')).status === 401, 'owner panel is closed without sign-in')
ok((await I('GET', '/platform/schools')).status === 401, "a school administrator cannot open the owner panel")
let o = await P('POST', '/platform/login', { username: 'test.owner', password: ownerPw }); ok(o.status === 200 && o.data.owner.mustChangePassword, 'owner signs in')
ok((await P('GET', '/platform/schools')).status === 403, 'owner must first choose a password')
await P('POST', '/platform/change-password', { currentPassword: ownerPw, newPassword: 'Tijaabo2026own' })
ok((await P('GET', '/students')).status === 401, 'an owner sign-in opens no school data')
const mk = (code, extra) => P('POST', '/platform/schools', { code, name: 'Madrasatu ' + code, nameAr: 'مدرسة', workingDays: [6, 0, 1, 2], classes: ['Halaqa A', 'Halaqa B'], modules: ['attendance', 'hifdh'], adminName: 'Maamule', adminUsername: 'admin', color: '#0f766e', currency: 'SOS', ...extra })
const t0 = Date.now(), a = await mk('alnuur'); ok(a.status === 201 && a.data.username === 'admin@alnuur', `create a hifdh-only madrasa (${a.status} ${a.data?.error?.message ?? ''}, ${Date.now() - t0} ms)`)
const b = await mk('ubax', { modules: ['attendance', 'schedule', 'finance', 'meals'], classes: ['Xannaano 1'] }); ok(b.status === 201, 'create a kindergarten')
ok((await mk('alnuur')).status === 409 && (await mk('itqaan')).status === 409, 'a code cannot be used twice')
ok((await mk('x;drop')).status === 400, 'a dangerous code is refused')
const open = async (c, r, pw) => { const l = await c('POST', '/auth/login', { username: r.data.username, password: r.data.password }); await c('POST', '/auth/change-password', { currentPassword: r.data.password, newPassword: pw }); return l }
const N = client(), U = client(); const nl = await open(N, a, 'Tijaabo2026nur'); await open(U, b, 'Tijaabo2026ubx')
ok(nl.data.user.mustChangePassword, 'new administrator must change the temporary password')
const nApp = (await N('GET', '/settings/app')).data
ok(nApp.school.name === 'Madrasatu alnuur' && nApp.currency === 'SOS' && nApp.brand.color === '#0f766e', 'the new school has its own name, currency and colour')
const kid = (c, name) => ({ student: { fullName: name, gender: 'male', classId: c, guardianName: 'Waalid', guardianPhone: '+252 615 777 888', consentInfoAccurate: true, consentNotifyChanges: true, consentDataUse: true }, feePlan: { tuitionAmount: 10 } })
const nc = (await N('GET', '/classes')).data, uc = (await U('GET', '/classes')).data
ok(nc.length === 2 && nc.every((c) => c.hifdh_enabled) && uc.length === 1 && !uc[0].hifdh_enabled, 'each school starts with its own classes')
const ne = await N('POST', '/students/enroll', kid(nc[0].id, 'Arday Nuur')), ue = await U('POST', '/students/enroll', kid(uc[0].id, 'Arday Ubax'))
ok(ne.status === 201 && ne.data.invoice === null && ne.data.student.admission_no.startsWith('ALN-'), 'madrasa enrolls with its own number and no bill')
ok(ue.status === 201 && ue.data.invoice, 'kindergarten enrolls with a bill')
const names = async (c) => (await c('GET', '/students')).data.rows.map((r) => r.full_name).join()
ok(await names(N) === 'Arday Nuur' && await names(U) === 'Arday Ubax', 'each school sees only its own students')
ok(JSON.stringify((await I('GET', '/students')).data) === JSON.stringify(iStudents), "Itqaan's list did not change")
ok((await N('GET', '/fees/invoices')).status === 403 && (await N('GET', '/website')).status === 403 && (await U('GET', '/hifdh/config')).status === 403 && (await N('GET', '/hifdh/config')).status === 200, 'switched-off parts are closed even to the administrator')
// same names, same numbers, different schools
ok((await client()('POST', '/auth/login', { username: 'admin', password: 'Tijaabo2026nur' })).status === 401, "a madrasa password does not open Itqaan's account of the same name")
ok((await client()('POST', '/auth/login', { username: 'admin@ubax', password: 'Tijaabo2026nur' })).status === 401, '…nor another school')
ok((await client()('POST', '/auth/login', { username: 'admin', school: 'alnuur', password: 'Tijaabo2026nur' })).status === 200, 'a remembered school needs no @ part')
// forging and mixing
const F = client(), p = jwt.decode(N.jar.itq_session)
F.jar.itq_session = jwt.sign({ tv: p.tv, sch: 'ubax' }, 'wrong-secret', { subject: p.sub }); ok((await F('GET', '/students')).status === 401, 'a forged school in the session is refused')
F.jar.itq_session = N.jar.itq_session; ok((await F('GET', '/students?school=ubax', null, { headers: { 'X-School': 'ubax' } })).data.rows[0].full_name === 'Arday Nuur', 'asking for another school in the address or header changes nothing')
F.jar.itq_session = jwt.sign({ tv: 0, sch: 'majiro' }, SECRET, { subject: '1' }); ok((await F('GET', '/students')).status === 401, 'an unknown school is refused, not sent to Itqaan')
F.jar.itq_session = P.jar.itq_owner; ok((await F('GET', '/students')).status === 401, 'an owner token is not a school session')
ok((await N('POST', '/staff', { fullName: 'Qof', position: 'other', login: { enabled: true, username: 'x@ubax', password: 'Tijaabo2026', role: 'teacher' } })).status === 400, 'a madrasa username cannot carry another school')
ok((await I('POST', '/staff', { fullName: 'Qof', position: 'other', login: { enabled: true, username: 'x@ubax', password: 'Tijaabo2026', role: 'teacher' } })).status === 400, 'nor can an Itqaan username')
// many requests of all schools at once
const all = await Promise.all(Array.from({ length: 300 }, (_, i) => [I, N, U][i % 3]).map(async (c) => [c, await names(c)]))
const want = new Map([[I, iStudents.rows.map((r) => r.full_name).join()], [N, 'Arday Nuur'], [U, 'Arday Ubax']])
ok(all.every(([c, got]) => got === want.get(c)), '300 requests at the same time never mix schools')
// large uploads run through stream callbacks: the school must survive them
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300000)]).toString('base64')
ok((await P('PUT', '/platform/schools/alnuur/logo', { data: 'data:image/jpeg;base64,' + jpg })).status === 204, 'owner uploads a logo')
const lg = (await N('GET', '/settings/app')).data.brand.logo; ok((await client()('GET', lg.slice(4))).headers.get('content-type') === 'image/jpeg', 'the logo is shown')
const w = (await I('POST', '/website/media', { data: 'data:image/jpeg;base64,' + jpg })); ok(w.status === 201, 'Itqaan website uploads still work')
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(3e6)]); const v = await I('POST', '/website/media/video', null, { body: mp4, headers: { 'Content-Type': 'video/mp4' } }); ok(v.status === 201, 'Itqaan website video still uploads')
ok((await client()('GET', '/public/website')).data.content.brand.name === 'ITQAAN ACADEMY', 'itqaanacademy.com still gets its content')
// database level
const dbs = new pg.Client('postgres://itqaan:itqaan@localhost:5434/ms_test'); await dbs.connect()
const { createHmac } = await import('node:crypto'), dpw = createHmac('sha256', SECRET).update('school-db:alnuur').digest('hex')
const tryDb = async (db) => { const c = new pg.Client({ host: 'localhost', port: 5434, user: 'ms_test_s_alnuur', password: dpw, database: db }); try { await c.connect(); await c.end(); return 'open' } catch (e) { return e.code } }
ok(await tryDb('ms_test_s_alnuur') === 'open' && (await Promise.all(['ms_test', 'ms_test_s_ubax', 'ms_test_platform'].map(tryDb))).every((x) => x === '42501'), "a school's database login cannot open any other database")
// pause, reset
await P('PUT', '/platform/schools/alnuur/status', { status: 'paused' })
ok((await N('GET', '/students')).status === 401 && (await client()('POST', '/auth/login', { username: 'admin@alnuur', password: 'Tijaabo2026nur' })).status === 401 && (await U('GET', '/students')).status === 200, 'pausing one school closes only that one')
await P('PUT', '/platform/schools/alnuur/status', { status: 'active' }); ok((await N('GET', '/students')).status === 200, 'and it opens again with everything in place')
ok((await P('PUT', '/platform/schools/itqaan/status', { status: 'paused' })).status === 404 && (await P('POST', '/platform/schools/itqaan/reset-admin')).status === 404, 'the owner panel cannot pause or change Itqaan')
const rs = await P('POST', '/platform/schools/ubax/reset-admin'); ok((await client()('POST', '/auth/login', { username: rs.data.username, password: rs.data.password })).status === 200 && (await U('GET', '/students')).status === 401, "owner resets a school administrator's password")
const list = (await P('GET', '/platform/schools')).data; ok(list.length === 3 && !JSON.stringify(list).includes('Arday') && list[1].counts.students === 1, 'the owner sees counts, never names')
// a broken school must not hurt the others
await dbs.query('ALTER DATABASE ms_test_s_ubax ALLOW_CONNECTIONS false'); await dbs.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='ms_test_s_ubax'")
const ub = (await U('GET', '/settings/public?school=ubax')).status; ok(ub >= 500 && (await N('GET', '/students')).status === 200 && (await I('GET', '/students')).status === 200, `one broken school (${ub}) leaves the others working`)
await dbs.query('ALTER DATABASE ms_test_s_ubax ALLOW_CONNECTIONS true'); await dbs.end()
console.log(bad ? `${bad}/${n} FAILED` : `ALL ${n} PASSED`); process.exit(bad ? 1 : 0)
