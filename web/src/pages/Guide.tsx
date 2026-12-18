import { BookOpen, BookOpenCheck, CalendarClock, ClipboardCheck, GraduationCap, HelpCircle, LayoutDashboard, Lightbulb, Settings, Trophy, UserPlus, UsersRound, Wallet, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, PageHeader, Segmented } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'

type L = readonly [string, string]
interface Section {
  id: string
  role: 'teacher' | 'admin'
  icon: LucideIcon
  title: L
  intro: L
  to?: string
  steps: L[]
  tip?: L
}

const SECTIONS: Section[] = [
  {
    id: 'start',
    role: 'teacher',
    icon: LayoutDashboard,
    title: ['1. Bilawga maalinta', '1. Starting your day'],
    intro: ['Marka aad gasho nidaamka, waxaad ku arkaysaa Guddiga (Dashboard).', 'After you sign in you land on the Dashboard.'],
    to: '/',
    steps: [
      ['Guddiga waxaa ka muuqda fasalladaada oo dhan iyo tirada ardayda.', 'The Dashboard shows all your classes and student counts.'],
      ['Fasal kasta waxaa ku hoos yaal saddex badhan: Xifdinta, Jadwalka iyo Xaadirinta.', 'Each class has three buttons: Hifdh, Timetable and Attendance.'],
      ['Dhagsii badhanka aad rabto si aad u gasho bogga ku habboon fasalkaas.', 'Press a button to open that page already set to the class.'],
    ],
    tip: ['Maalin kasta ku bilow xaadirinta, kadibna qor xifdinta.', 'Every day, take attendance first, then record hifdh.'],
  },
  {
    id: 'attendance',
    role: 'teacher',
    icon: ClipboardCheck,
    title: ['2. Xaadirinta', '2. Attendance'],
    intro: ['Xaadirintu waa tallaabada ugu horreysa maalin kasta.', 'Attendance is the first step each day.'],
    to: '/attendance',
    steps: [
      ['Fur Xaadirinta oo dooro fasalkaaga.', 'Open Attendance and choose your class.'],
      ['Taabo "Dhammaan calaamadee Jooga" haddii ay inta badan joogaan.', 'Press "Mark all present" if most children are here.'],
      ['Ardayga aan joogin u beddel Maqan, Daahay ama Fasax.', 'Change anyone who is not here to Absent, Late or Excused.'],
      ['Taabo "Kaydi xaadirinta".', 'Press "Save attendance".'],
    ],
    tip: ['Ardayga maqan ma muuqdo xifdinta maalinta, markaa xaadirintu waa inay horeysaa.', 'Absent children are skipped on the daily hifdh sheet, so attendance comes first.'],
  },
  {
    id: 'hifdh-daily',
    role: 'teacher',
    icon: BookOpenCheck,
    title: ['3. Qorista xifdinta maalinlaha ah', '3. Recording daily hifdh'],
    intro: ['Xifdinta → tab-ka "Maalinta". Waxaa halkan lagu qoraa casharka maanta ee arday kasta. Waxay muujisaa fasallada Qur\'aanka oo keliya.', 'Hifdh → "Daily" tab. Record each child\'s lesson for the day here. Only Qur\'an classes are listed.'],
    to: '/hifdh',
    steps: [
      ['Dooro fasalka iyo taariikhda (si caadi ah waa maanta).', 'Choose the class and date (today by default).'],
      ['Ardayga kasta oo fasalka Qur\'aanka ku jira wuu xifdiyaa. Cashar cusub: dooro suurada iyo aayadda uu ka bilaabay, kadibna meesha uu ku dhammeeyay, geli tirada sadarka. Bilawga waa horey loogu buuxiyey.', 'Every child in a Qur\'an class memorises. New lesson: pick the surah and ayah where it starts and ends, then enter the number of lines. The start is pre-filled.'],
      ['Dooro qiimeynta: Aad u wanaagsan, Wanaagsan, Daciif, ama Ma sameyn (haddii uusan casharka sameyn).', 'Pick the result: Excellent, Good, Weak, or Not done (if he/she did not do the lesson).'],
      ['Murajaco: taabo "+ Murajaco" oo qor waxa dib loo eegay.', 'Revision: press "+ Revision" and record what was reviewed.'],
      ['Ugu dambeyn taabo "Kaydi xifdinta" hoosta. Hal mar ayaa fasalka oo dhan la keydiyaa.', 'Finally press "Save hifdh" at the bottom. The whole class is saved at once.'],
    ],
    tip: [
      'Haddii aad khalad gashay, bedel qoraalka oo mar kale kaydi, ama taabo X si aad u tirtirto. Macallinku wuxuu wax ka bedeli karaa maalmaha ugu dambeeyay oo keliya (7 maalmood sida caadiga ah).',
      'If you made a mistake, change it and save again, or press X to remove it. Teachers can edit only recent days (7 by default).',
    ],
  },
  {
    id: 'exams',
    role: 'teacher',
    icon: Trophy,
    title: ['4. Imtixaanka iyo tartanka Arbaca', '4. Wednesday exam and competition'],
    intro: ['Arbaco waa maalinta imtixaanka iyo tartanka xifdinta.', 'Wednesday is the hifdh exam and competition day.'],
    to: '/hifdh?tab=exams',
    steps: [
      ['Xifdinta → tab-ka "Imtixaan & Tartan". Taariikhda waa Arbacadii u dambaysay.', 'Hifdh → "Exam & Competition" tab. The date is the latest Wednesday.'],
      ['Qor waxa la imtixaamay (ikhtiyaari) iyo dhibcaha 0–100 ardayga kasta.', 'Enter what was examined (optional) and a score from 0 to 100 for each child.'],
      ['Kaalinta waxay isbeddelaysaa marka aad dhibcaha qorayso, saddexda ugu sarreeyana waa la muujiyaa.', 'Ranks update as you type scores and the top three are shown.'],
      ['Taabo "Kaydi natiijooyinka".', 'Press "Save results".'],
    ],
  },
  {
    id: 'progress',
    role: 'teacher',
    icon: GraduationCap,
    title: ['5. Eegista horumarka ardayga', '5. Checking a child\'s progress'],
    intro: ['Nidaamku wuxuu isbarbar dhigaa halka ardayga marayo iyo halka jadwalka akadeemiyada ka rabo.', 'The system compares where a child is with where the academy schedule says they should be.'],
    to: '/hifdh?tab=board',
    steps: [
      ['Xifdinta → tab-ka "Horumarka" waxay muujisaa fasalka oo dhan: juz-ka hadda, sadarka la xifday, iyo sadarka laga rabo.', 'Hifdh → "Progress" tab shows the whole class: current juz, lines memorised and lines expected.'],
      ['Waafaqsan = wuu socdaa sida jadwalka. Hor socda = wuu ka dhaqso badan yahay. Dib u dhacay = wuu ka hooseeyaa ugu yaraan jadwalka.', 'On track = following the schedule. Ahead = faster. Behind = below the schedule minimum.'],
      ['Magaca ardayga taabo si aad u aragto bogga uu marayo, garaafka, khariidadda juz-ka, taariikhda iyo imtixaannada.', 'Press a child\'s name to see their page, chart, juz map, history and exams.'],
      ['Badhanka "Daabac" wuxuu sameeyaa Warqadda Horumarka ee waalidka loo siin karo.', 'The "Print" button makes a Progress Card you can give to parents.'],
      ['Si aad u beddesho hadafka ardayga gaar ah (tusaale sadar badan ama yar), fur bogga ardayga oo taabo "Qorshaha ardayga".', 'To set a personal target, open the child\'s page and press "Student plan".'],
    ],
    tip: ['Ardayga maqan lama xisaabiyo maalmahaas, markaa xaadirintu waa muhiim si horumarku u noqdo mid cadaalad ah.', 'Days a child was absent are not counted against them, so accurate attendance keeps progress fair.'],
  },
  {
    id: 'schedule',
    role: 'teacher',
    icon: CalendarClock,
    title: ['6. Jadwalka fasalka', '6. Class timetable'],
    intro: ['Fasal kasta wuxuu leeyahay jadwalkiisa. Macallinka fasalka ayaa arki kara oo beddeli kara.', 'Each class has its own timetable. The class teacher can view and change it.'],
    to: '/schedule',
    steps: [
      ['Fur Jadwalka oo dooro fasalka.', 'Open Timetable and choose the class.'],
      ['Haddii jadwal aan la samayn, taabo "Samee jadwal", kadibna "Ku dar xilli".', 'If none exists, press "Create timetable", then "Add period".'],
      ['Ku qor bilaaw, dhamaad (24-saac), magaca shaqada iyo nooca. Muddada si toos ah ayaa loo xisaabiyaa.', 'Enter start, end (24-hour), the activity name and its type. Duration is calculated for you.'],
      ['Taabo "Kaydi". Xilliyadu way is dul saari karin.', 'Press "Save". Periods cannot overlap.'],
    ],
  },
  {
    id: 'a-classes',
    role: 'admin',
    icon: BookOpen,
    title: ['A. Fasallada iyo macallimiinta', 'A. Classes and teachers'],
    intro: ['Macallinku wuxuu arkaa fasallada loo xilsaaray oo keliya.', 'A teacher only sees the classes assigned to them.'],
    to: '/classes',
    steps: [
      ['Fasallada → samee ama wax ka beddel fasal.', 'Classes → create or edit a class.'],
      ['Dooro nooca fasalka: "Fasal Qur\'aan" (xifdin iyo jadwalka Qur\'aanka) ama "Fasal bilaaw" (Xanaano / Higgaad). Fasalka bilaaw Qur\'aanka ma raaco; jadwal iyo horumar u gaar ah ayaa mustaqbalka loo sameyn doonaa.', 'Choose the class type: "Qur\'an class" (hifdh and the Qur\'an schedule) or "Foundation class" (Xanaano / Higgaad). Foundation classes do not follow the Qur\'an; their own schedule and progress will be built later.'],
      ['Ku dooro macallinka/macallimiinta fasalka u xilsaaran.', 'Select the teacher(s) responsible for the class.'],
      ['Macallin cusub marka hore ku dar bogga Shaqaalaha (si uu u helo akoon).', 'Add a new teacher on the Staff page first (so they get an account).'],
    ],
  },
  {
    id: 'a-staff',
    role: 'admin',
    icon: UsersRound,
    title: ['B. Shaqaalaha iyo akoonnada', 'B. Staff and accounts'],
    intro: ['Halkan waxaad ku darsataa macallimiinta iyo shaqaalaha kale.', 'Add teachers and other staff here.'],
    to: '/staff',
    steps: [
      ['Shaqaalaha → "Ku dar" oo buuxi xogta.', 'Staff → "Add" and fill in the details.'],
      ['Macallinka u sii magaca isticmaalaha iyo furaha ku meel gaarka ah; waxaa lagu qasbayaa inuu beddelo marka uu galo.', 'Give the teacher a username and temporary password; they must change it at first sign-in.'],
    ],
  },
  {
    id: 'a-enroll',
    role: 'admin',
    icon: UserPlus,
    title: ['C. Diiwaangelinta arday cusub', 'C. Enrolling a new student'],
    intro: ['Diiwaangelin → buuxi foomka waalidka iyo ardayga.', 'Enrollment → fill in the parent and student form.'],
    to: '/enroll',
    steps: [
      ['Buuxi xogta ardayga, waalidka, caafimaadka iyo oggolaanshaha.', 'Fill in the student, guardian, health and consent details.'],
      ['Dooro fasalka iyo qorshaha lacagta.', 'Choose the class and the fee plan.'],
      ['Ardayga cusub ee hore wax u xifday: fur bogga ardayga (Xifdinta → magaca) oo geli sadarka hore ee "Qorshaha ardayga" (1 juz = 300 sadar).', 'A new student who already memorised some: open their page (Hifdh → name) and enter the lines in "Student plan" (1 juz = 300 lines).'],
    ],
  },
  {
    id: 'a-pace',
    role: 'admin',
    icon: Settings,
    title: ['D. Jadwalka Xifdinta (xawaaraha)', 'D. Hifdh schedule (pace)'],
    intro: ['Xifdinta → "Jadwalka Xifdinta" waa miiska xawaaraha juz kasta. Waa halka laga xisaabiyo "halka laga rabo".', 'Hifdh → "Hifdh Schedule" is the pace table for each juz. It is what "where they should be" is calculated from.'],
    to: '/hifdh?tab=pace',
    steps: [
      ['Waxaad bedeli kartaa sadarka ugu yar iyo ugu badan ee maalintii juz kasta.', 'You can change the minimum and maximum lines per day for each juz.'],
      ['Dooro maalmaha xifdinta cusub (Sabti–Talaado), maalinta imtixaanka (Arbaco) iyo hab-raaca juz-ka (Camma marka hore).', 'Choose the new-lesson days (Sat–Tue), the exam day (Wed) and the juz order (Amma first).'],
      ['Taabo "Kaydi". Macallimiintu waxay arki karaan laakiin ma beddeli karaan.', 'Press "Save". Teachers can view it but not change it.'],
    ],
  },
  {
    id: 'a-money',
    role: 'admin',
    icon: Wallet,
    title: ['E. Lacagaha iyo warbixinnada', 'E. Fees and reports'],
    intro: ['Lacagaha: qaado, biilal iyo qarashaad. Warbixinno: xaadirin, lacag iyo ardayda.', 'Fees: payments, invoices and expenses. Reports: attendance, finance and students.'],
    to: '/fees',
    steps: [
      ['Lacagaha → samee biilasha bisha oo diiwaangeli lacagaha la helay.', 'Fees → generate the month\'s invoices and record payments received.'],
      ['Warbixinno → dooro warbixinta, taariikhda, kadibna soo saar ama daabac.', 'Reports → pick a report and dates, then export or print.'],
    ],
  },
]

const GLOSSARY: { term: L; meaning: L }[] = [
  { term: ['Cashar cusub', 'New lesson'], meaning: ['Waxa ardayga maanta cusub u xifdiyay.', 'What the child newly memorised today.'] },
  { term: ['Murajaco', 'Revision'], meaning: ['Dib u eegis waxa hore loo xifdiyay.', 'Reviewing what was memorised before.'] },
  { term: ['Sadar', 'Line'], meaning: ['Cutubka cabbirka xifdinta: 1 bog = 15 sadar, 1 juz = 300 sadar.', 'The unit of measure: 1 page = 15 lines, 1 juz = 300 lines.'] },
  { term: ['Waafaqsan / Hor socda / Dib u dhacay', 'On track / Ahead / Behind'], meaning: ['Isbarbardhigga horumarka ardayga iyo jadwalka akadeemiyada.', 'How the child compares with the academy schedule.'] },
  { term: ['Juz 1 = Camma', 'Juz 1 = Amma'], meaning: ['Juz-ka ugu horreeya ee ardayga xifdiyo waa Camma (juz 30).', 'The first juz a child memorises is Amma (juz 30).'] },
]

export default function Guide() {
  const { t, lang } = useT()
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher')
  const i = lang === 'so' ? 0 : 1
  const list = SECTIONS.filter((s) => s.role === role)

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        icon={<HelpCircle className="h-5 w-5" />}
        title={lang === 'so' ? 'Sida loo isticmaalo nidaamka' : 'How to use the system'}
        subtitle={lang === 'so' ? 'Tallaabo-tallaabo, maalin kasta' : 'Step by step, every day'}
      />

      {isAdmin && (
        <div className="mb-5">
          <Segmented
            value={role}
            onChange={setRole}
            options={[
              { value: 'teacher', label: lang === 'so' ? 'Macallin (maalinlaha)' : 'Teacher (daily)' },
              { value: 'admin', label: lang === 'so' ? 'Maamule' : 'Administrator' },
            ]}
          />
        </div>
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        {list.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-800 hover:border-burgundy-300">
            {s.title[i]}
          </a>
        ))}
      </div>

      <div className="space-y-5">
        {list.map((s) => (
          <section key={s.id} id={s.id} className="card scroll-mt-24 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-burgundy-200 bg-burgundy-50 text-burgundy-800">
                <s.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-heading text-lg font-bold text-charcoal-900">{s.title[i]}</h2>
                <p className="mt-0.5 text-sm text-slate-600">{s.intro[i]}</p>
              </div>
              {s.to && (
                <Link to={s.to} className="shrink-0">
                  <Button size="sm" variant="secondary">{lang === 'so' ? 'Fur bogga' : 'Open page'}</Button>
                </Link>
              )}
            </div>
            <ol className="mt-4 space-y-2.5">
              {s.steps.map((st, n) => (
                <li key={n} className="flex gap-3 text-sm text-charcoal-800">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-burgundy-800 text-xs font-bold text-white">{n + 1}</span>
                  <span className="leading-relaxed">{st[i]}</span>
                </li>
              ))}
            </ol>
            {s.tip && (
              <div className="mt-4 flex gap-2.5 rounded-xl bg-amberGold-50 p-3 text-sm text-amberGold-800">
                <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{s.tip[i]}</span>
              </div>
            )}
          </section>
        ))}

        <Card title={lang === 'so' ? 'Erayada muhiimka ah' : 'Key terms'} padded={false}>
          <dl className="divide-y divide-slate-100">
            {GLOSSARY.map((g) => (
              <div key={g.term[0]} className="grid gap-1 px-5 py-3 sm:grid-cols-[14rem_1fr]">
                <dt className="text-sm font-semibold text-charcoal-900">{g.term[i]}</dt>
                <dd className="text-sm text-slate-600">{g.meaning[i]}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <p className="pb-6 text-center text-xs text-slate-400">{t('app.system')}</p>
      </div>
    </div>
  )
}
