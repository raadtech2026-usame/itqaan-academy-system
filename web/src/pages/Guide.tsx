import { BookOpen, BookOpenCheck, CalendarClock, ClipboardCheck, Globe, GraduationCap, HelpCircle, LayoutDashboard, Layers, Lightbulb, Mic, Settings, Trophy, UserPlus, UsersRound, Wallet, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, PageHeader, Segmented } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useT } from '../lib/i18n'
import { NAV } from '../lib/nav'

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
      ['Dooro fasalka iyo taariikhda (si caadi ah waa maanta). Arday kasta wuxuu leeyahay hal foom: Cashar, Muraajaco iyo Subac.', 'Choose the class and date (today by default). Each child has one form: Lesson, Revision and Subac.'],
      ['Cashar: bilowga waa horey loogu buuxiyay (meeshii ardaygu ku joogsaday). Dooro oo keliya aayadda uu ku dhammeeyay. Liiska aayadaha waxaa ku qoran inta sadar ee aayad kasta gaarayso, tusaale "17 · 5 sadar".', 'Lesson: the start is already filled in (where the child stopped). Only choose the ayah they reached. The ayah list shows how many lines each choice makes, e.g. "17 · 5 lines".'],
      ['Juz Camma wuxuu ka bilaabmaa An-Naas oo kor ayuu u socdaa. Haddii casharku laba suuradood yahay, "Ilaa" ka dooro suuradda xigta, tusaale An-Naas 1 ilaa Al-Falaq 5.', 'Juz Camma starts at An-Naas and goes up. If a lesson covers two surahs, pick the next surah under "To", e.g. An-Naas 1 to Al-Falaq 5.'],
      ['Sadarka iyo natiijada nidaamka ayaa xisaabiya. Tusaale mustawe 5–7 sadar ah: ka yar 5 = Daciif, 5–7 = Fiican, ka badan 7 = Aad u fiican. Natiijada gacanta laguma beddeli karo; waxay isbeddeshaa oo keliya marka aayadaha la beddelo.', 'The system works out the lines and the grade. Example for a level of 5–7 lines: below 5 = Weak, 5–7 = Good, above 7 = Excellent. The grade cannot be changed by hand; it changes only when the ayahs change.'],
      ['Muraajaco (dareesi): dooro suuradda iyo aayadaha. Natiijadeeda sidoo kale nidaamka ayaa ka saara sadarka, isla xadka casharka. Haddii ardaygu waxba akhrin, taabo "Ma sameyn".', 'Revision: choose the surah and ayahs. Its grade also comes from the lines, against the same range as the lesson. If the child recited nothing, tap "Not done".'],
      ['Subac: dooro suuradda laga bilaabay iyo suuradda lagu dhammeeyay (tusaale An-Naas → Al-Fiil), taabo "Geli subac", kadibna + gef kasta. Haddii subac-ka maalintaas hore loo qoray, natiijadiisa ayaa muuqata, mar labaadna laguma weydiinayo.', 'Subac: choose the surah it starts from and the surah it ends with (e.g. An-Naas → Al-Fiil), press "Enter subac", then + for every mistake. If today\'s subac was already recorded, its result is shown and you are not asked again.'],
      ['Ardaygii aan casharka sameyn: taabo "Ma sameyn". Ugu dambeyn taabo "Kaydi xifdinta" hal mar; fasalka oo dhan ayaa la kaydiyaa.', 'If a child did not do the lesson press "Not done". Finally press "Save hifdh" once; the whole class is saved.'],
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
      ['Xifdinta → tab-ka "Arbacada". Taariikhda waa Arbacadii u dambaysay.', 'Hifdh → "Wednesday" tab. The date is the latest Wednesday.'],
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
      ['Xifdinta → "Natiijooyinka" → "Horumarka" waxay muujisaa fasalka oo dhan: meesha uu ardaygu marayo, inta uu mustawaha ka dhammeeyay, iyo celceliskiisa maalintii.', 'Hifdh → "Results" → "Progress" shows the whole class: where each child is, how much of the level is done, and their daily average.'],
      ['Xaaladda waxaa laga qaadaa celceliska. Tusaale 5–7 sadar: celcelis 6 = Fiican, 8 = Aad u fiican, 3 = Daciif.', 'The status comes from the average. Example for 5–7 lines: average 6 = Good, 8 = Excellent, 3 = Weak.'],
      ['Magaca ardayga taabo si aad u aragto bogga uu marayo, garaafka, khariidadda juz-ka, taariikhda iyo imtixaannada.', 'Press a child\'s name to see their page, chart, juz map, history and exams.'],
      ['Badhanka "Daabac" wuxuu sameeyaa Warqadda Horumarka ee waalidka loo siin karo.', 'The "Print" button makes a Progress Card you can give to parents.'],
      ['Si aad u beddesho hadafka ardayga gaar ah (tusaale sadar badan ama yar), fur bogga ardayga oo taabo "Qorshaha ardayga".', 'To set a personal target, open the child\'s page and press "Student plan".'],
    ],
    tip: ['Ardayga maqan lama xisaabiyo maalmahaas, markaa xaadirintu waa muhiim si horumarku u noqdo mid cadaalad ah.', 'Days a child was absent are not counted against them, so accurate attendance keeps progress fair.'],
  },
  {
    id: 'weekly',
    role: 'teacher',
    icon: Trophy,
    title: ['5b. Natiijada usbuuca iyo kaarka', '5b. Weekly results and the card'],
    intro: ['Nidaamku wuxuu u xisaabiyaa arday kasta dhibco maalin kasta (cashar 10, dareesi/muraajaco 5, subac subax 5, subac galab 5 = 25) iyo imtixaanka Arbacada (100). Waxba dheeraad ah looma qorayo: waxaa laga qaadaa waxaad horey u qortay.', 'The system gives every child marks each day (lesson 10, revision 5, morning subac 5, afternoon subac 5 = 25) plus the Wednesday exam (100). Nothing extra to type: it uses what you already recorded.'],
    to: '/hifdh?tab=week',
    steps: [
      ['Xifdinta → "Natiijooyinka" → "Usbuuca" wuxuu muujiyaa fasalka (ama qooxda) oo loo kala saaray kaalinta usbuuca: maalin walba, wadarta maalmaha, Arbaco iyo wadarta guud. Usbuuca wuxuu bilaabmaa Sabti.', 'Hifdh → "Results" → "Week" ranks the class (or a group) for the week: each day, days total, Wednesday and the grand total. The week starts on Saturday.'],
      ['Casharka: Fiican ama Aad u fiican = dhibcaha oo dhan (10/10), Daciif = 50%, Ma sameyn = 0. Muraajacada: Aad u fiican = dhibcaha oo dhan, Fiican = 80%, Daciif = 50%.', 'Lesson: Good or Excellent = full marks (10/10), Weak = 50%, Not done = 0. Revision: Excellent = full marks, Good = 80%, Weak = 50%.'],
      ['Subac: foomka maalinta wuxuu leeyahay "Subac subaxii" iyo "Subac galabtii" (ama hal subac, sida dugsigu doortay). Gef kasta hal dhibic ayaa laga jarayaa 5-ta dhibcood.', 'Subac: the daily form has "Morning subac" and "Afternoon subac" (or just one, as the school chose). Each mistake takes one point off the 5.'],
      ['Imtixaanka Arbacada: tab-ka "Arbacada" wuxuu leeyahay 6 qaybood (Tafsiir, Magacyada Alle, Ciyaaro cilmiyeed, Tartan Qur\'aan 50, Zaadul Muslim, Xusni Muslim). Geli dhibcaha qayb kasta; wadarta iyo kaalinta si toos ah ayay u soo baxaan.', 'Wednesday exam: the "Wednesday" tab has 6 parts (Tafsir, Names of Allah, Educational games, Qur\'an competition 50, Zaadul Muslim, Xusni Muslim). Enter each part; the total and rank appear automatically.'],
      ['Magaca ardayga taabo si aad u aragto **Kaarka usbuuca** (qaabka warqadda) oo aad daabici karto si aad waalidka ugu dirto.', 'Press a child\'s name to open the **weekly card** (laid out like the paper form) and print it for parents.'],
    ],
    tip: ['Maamuluhu wuxuu beddeli karaa dhibcaha maalinta iyo qaybaha imtixaanka: Xifdinta → Dejinta → Mustawayaasha → "Dhibcaha iyo imtixaanka Arbacada". Wadarta qaybaha waa inaysan dhaafin 100.', 'The admin can change the daily marks and exam parts: Hifdh → Setup → Levels → "Marks and the Wednesday exam". The parts cannot add up to more than 100.'],
  },
  {
    id: 'groups',
    role: 'teacher',
    icon: UsersRound,
    title: ['6. Qooxyada', '6. Groups'],
    intro: ['Fasalka waxaad u qaybin kartaa qoox-qoox, qoox walbana wuxuu leeyahay mustawaa iyo jadwal. Macallinka fasalka ayaa masuul ka ah qoox kasta oo fasalkiisa ku jira.', 'You can split a class into groups, each with its own level and timetable. The class teacher is responsible for every group in the class.'],
    to: '/hifdh?tab=groups',
    steps: [
      ['Xifdinta → "Dejinta" → "Qooxyada" → "Qoox cusub". Qor magaca (tusaale "Qoox 1") oo dooro mustawaha maamuluhu horey u sameeyay.', 'Hifdh → "Setup" → "Groups" → "New group". Type a name (e.g. "Group 1") and pick a level the admin has already set up.'],
      ['Haddii qooxdu leedahay qoondo ama maalmo kala duwan oo mustawaha ka duwan, geli "Qoondo gaar ah" ama dooro maalmaha.', 'If the group needs a different quota or days from its level, fill "Own quota" or pick the days.'],
      ['Taabo "Dooro ardayda" oo calaamadee ardayda qooxdan ku jira. Arday waxa uu ku jiri karaa hal qoox oo keliya.', 'Press "Choose students" and tick the children in the group. A child can be in one group only.'],
      ['Ardayga hore wax u xifday: fur bogga ardayga → "Qorshaha ardayga" → geli sadarka hore loo xifday, ama taabo "Ku bilow bilowga mustawaha".', 'A child who has already memorised: open their page → "Student plan" → enter the lines done, or press "Start at the start of the level".'],
      ['Arday gaar ah oo jadwal gooni ah leh: qorshihiisa ka dooro mustawaha gaarka ah, qoondo ama maalmo. Waxay xukumaan qooxda.', 'A child with an individual timetable: in their plan set a personal level, quota or days. They override the group.'],
      ['Marka qooxdu mustawaha dhammayso, ku beddel mustawaha cusub "Wax ka beddel qooxda". Taariikhda mustawayaasha waa la kaydiyaa.', 'When the group finishes a level, change it to the next one with "Edit group". The level history is kept.'],
    ],
    tip: ['Marka mustawaha ama qoondada la beddelo, "halka ay joogi lahaayeen" waxaa laga xisaabiyaa maalintaas; xogtii hore ma beddelmayso.', 'When a level or quota changes, "where they should be" is counted from that day; earlier records are untouched.'],
  },
  {
    id: 'subac',
    role: 'teacher',
    icon: Mic,
    title: ['7. Subac', '7. Subac'],
    intro: ['Subac waa marka suurado (laga bilaabo suurad ilaa suurad) la geliyo oo ardayda isku xigaan, mid walba aayad qaato. Gef kasta waxaa laga jaraa hal dhibic.', 'Subac is when a stretch of surahs (from one surah to another) is recited and the children take turns, one ayah each. Every mistake costs a point.'],
    to: '/hifdh?tab=subac',
    steps: [
      ['Xifdinta → "Natiijooyinka" → "Subac" → "Subac cusub" (marka koox dhan hal mar la tijaabinayo). Dooro taariikhda, suuradda laga bilaabay iyo suuradda lagu dhammeeyay.', 'Hifdh → "Results" → "Subac" → "New subac" (to test a whole group at once). Choose the date, the first surah and the last surah.'],
      ['Dooro ardayda subaca gelaya: fasalka oo dhan, ama kaliya qooxda aad doorato (chips-ka sare).', 'Choose who is in it: the whole class, or just one group (the chips at the top).'],
      ['Taabo "Bilow subaca". Marka ardayga uu gafo taabo "Gef" ee magaciisa; haddii aad si khalad ah u taabatay taabo "−".', 'Press "Start subac". Each time a child makes a mistake press "Mistake" next to their name; press "−" if you tapped by mistake.'],
      ['Ugu dambeyn taabo "Kaydi subaca". Waxaad arkaysaa ardayda ugu fiican (gef la\'aan) iyo kuwa ugu gafgafsan.', 'Finally press "Save subac". You see the best children (fewest mistakes) and the weakest.'],
    ],
    tip: ['Maamuluhu wuxuu dooran karaa laba subac (subax iyo galab), hal subac, ama in macallinku waqtiga doorto: Habaynta → Subaca.', 'The admin can choose two subacs (morning and afternoon), one, or letting the teacher pick the time: Settings → Subac.'],
  },
  {
    id: 'edu-report',
    role: 'teacher',
    icon: GraduationCap,
    title: ['8. Warbixinta waxbarasho', '8. Education report'],
    intro: ['Warbixinno → tab-ka "Waxbarasho" waxay ku tusinaysaa halka fasal kasta, qoox kasta iyo arday kasta marayo, iyo inta laga rabay.', 'Reports → "Education" tab shows where each class, group and child is, and where they should be.'],
    to: '/reports',
    steps: [
      ['Dooro muddada (laga bilaabo – ilaa) iyo fasalka. Kadibna dooro qoox gaar ah ama arday gaar ah haddii aad rabto.', 'Pick the period (from – to) and the class. Then optionally a single group or a single student.'],
      ['"Guudmar" wuxuu muujiyaa fasal iyo qoox kasta: mustawaha, boqolkiiba mustawaha iyo Qur\'aanka, sadarka muddada, inta socota iyo inta dib u dhacday, cashar iyo muraajaco la sameeyay, imtixaan iyo gefafka subaca.', '"Overview" shows each class and group: level, level and Qur\'an percentage, lines in the period, how many are on track or behind, lessons and revision done, exams and subac mistakes.'],
      ['"Ardayda" wuxuu muujiyaa arday kasta oo faahfaahsan: sadarka dhabta ah vs laga rabay, xaaladda, maqnaansho iyo imtixaan.', '"Students" shows every child in detail: actual vs expected lines, status, absences and exams.'],
      ['"Subac" wuxuu muujiyaa natiijooyinka subaca (gef iyo dhibco arday walba), ardayda ugu fiican iyo kuwa ugu gafgafsan.', '"Subac" shows subac results (mistakes and points per child), the best and the weakest.'],
      ['Badhamada "Eeg PDF" iyo "Excel" waxay soo saaraan warbixinta oo dhan (guudmar, arday, subac).', '"View PDF" and "Excel" export the whole report (overview, students, subac).'],
    ],
    tip: ['Macallinku wuxuu arkaa fasalladiisa oo keliya. Fasallada bilaawga ah (Xanaano / Higgaad) ma jiraan warbixintan.', 'Teachers only see their own classes. Foundation classes (Xanaano / Higgaad) are not in this report.'],
  },
  {
    id: 'schedule',
    role: 'teacher',
    icon: CalendarClock,
    title: ['9. Jadwalka fasalka', '9. Class timetable'],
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
      ['Doorka: "Macallin" (fasalladiisa oo keliya), "Maamule qaybeed" (fasallada oo dhan, laakiin qaybaha aad furto oo keliya) ama "Maamulaha guud" (wax walba).', 'Role: "Teacher" (own classes only), "Manager" (every class, but only the areas you open) or "Administrator" (everything).'],
      ['Awoodda qofka: qayb kasta dooro "Xiran", "Arag" ama "Maamul". "Lacagta oo dhan" waa hal qayb: "Qasnaji" lacag ayuu qabtaa oo keliya, "Arag" wax walba wuu eegaa, "Maamul" wax walba wuu qabtaa. Hoosta ka eeg menu-ga uu qofku arki doono.', 'What a person can do: set each area to "Closed", "View" or "Manage". "All money" is one area: "Cashier" only takes payments, "View" sees everything, "Manage" does everything. The menu they will get is shown underneath.'],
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
      ['Sawirka: foomka ka taabo "Ku dar sawir", ama ardayga hore u jiray ka taabo goobada magaciisa agteeda (bogga Ardayda ama boggiisa). Sawirku magaca ayuu la socdaa meel kasta.', 'Photo: press "Add photo" on the form, or for a child already registered press the circle beside the name (Students page or their own page). The photo goes with the name everywhere.'],
      ['Foomka adigu habee: Habaynta → Foomka Diiwaangelinta. Su\'aal kasta ka dhig Qasab, Ikhtiyaari ama Ka saar, kuna dar su\'aalahaaga.', 'Shape the form yourself: Settings → Enrollment Form. Make each question Required, Optional or Off, and add your own questions.'],
      ['Ardayga cusub ee hore wax u xifday: fur bogga ardayga (Xifdinta → magaca) oo geli sadarka hore ee "Qorshaha ardayga" (1 juz = 300 sadar).', 'A new student who already memorised some: open their page (Hifdh → name) and enter the lines in "Student plan" (1 juz = 300 lines).'],
    ],
  },
  {
    id: 'a-pace',
    role: 'admin',
    icon: Settings,
    title: ['D. Jadwalka guud ee akadeemiyada', 'D. Hifdh schedule (pace)'],
    intro: ['Xifdinta → "Dejinta" → "Mustawayaasha", hoosta bogga. Waxaa la isticmaalaa oo keliya ardayga aan mustawe, qoox ama hadaf u gaar ah lahayn.', 'Hifdh → "Setup" → "Levels", at the bottom. It is used only for a child with no level, group quota or personal target.'],
    to: '/hifdh?tab=pace',
    steps: [
      ['Waxaad bedeli kartaa sadarka ugu yar iyo ugu badan ee maalintii juz kasta.', 'You can change the minimum and maximum lines per day for each juz.'],
      ['Dooro maalmaha xifdinta cusub (Sabti–Talaado), maalinta imtixaanka (Arbaco) iyo hab-raaca juz-ka (Camma marka hore).', 'Choose the new-lesson days (Sat–Tue), the exam day (Wed) and the juz order (Amma first).'],
      ['Taabo "Kaydi". Macallimiintu waxay arki karaan laakiin ma beddeli karaan.', 'Press "Save". Teachers can view it but not change it.'],
    ],
  },
  {
    id: 'a-levels',
    role: 'admin',
    icon: Layers,
    title: ['E. Mustawayaasha xifdinta', 'E. Hifdh levels'],
    intro: ['Mustawe waa qayb Qur\'aanka ah (tusaale juz 4 ilaa juz 6), qoondo maalinle ah iyo maalmo. Nidaamku wuxuu xisaabiyaa inta ay qaadanayso.', 'A level is a stretch of the Qur\'an (e.g. juz 4 to juz 6), a daily quota and the days. The system works out how long it takes.'],
    to: '/hifdh?tab=pace',
    steps: [
      ['12 mustawe oo ka yimid "Jadwalka Xifdinta Qur\'aanka" ayaa diyaar ah. Mid kale: Xifdinta → "Dejinta" → "Mustawayaasha" → "Mustawaa cusub".', '12 levels from the academy\'s schedule are ready. For another one: Hifdh → "Setup" → "Levels" → "New level".'],
      ['Dooro juz-ka ugu horreeya iyo kan ugu dambeeya ee mustawahaas (1–30, juz-yada Qur\'aanka dhabta ah). Camma = juz 30.', 'Choose the first and last juz of the level (1–30, the real Qur\'an juz numbers). Amma = juz 30.'],
      ['Geli sadarka laga rabo maalintii: ugu yaraan iyo ugu badnaan, tusaale 5–7, iyo maalmaha usbuuca. Natiijada casharka iyo muddada mustawaha labadaba halkan ayaa laga xisaabiyaa (muddada waxaa lagu xisaabiyaa dhexda, 6).', 'Enter the lines asked for each day: at least and at most, e.g. 5–7, and the weekdays. Lesson grades and the length of the level both come from this (the length uses the middle, 6).'],
      ['Mustawaha waxaa loo dooran karaa fasalka oo dhan, qoox ama hal arday (Dejinta → Qooxyada). Midka ardayga ayaa ka horreeya kan qooxda, kan qooxduna kan fasalka. Mustawe tirtiray ma tirtirayo xogta xifdinta.', 'A level can be chosen for the whole class, a group or one child (Setup → Groups). The child\'s wins over the group\'s, the group\'s over the class\'s. Deleting a level does not delete memorisation records.'],
    ],
    tip: ['Sadarka waa kan dhabta ah ee Mushaf Madiina. Cinwaannada suuradaha iyo basmalada lama tiriyo.', 'Lines are the real lines of the Madina mushaf. Surah titles and the basmala are not counted.'],
  },
  {
    id: 'a-money',
    role: 'admin',
    icon: Wallet,
    title: ['F. Lacagaha iyo warbixinnada', 'F. Fees and reports'],
    intro: ['Lacagaha: qaado, biilal iyo qarashaad. Warbixinno: xaadirin, lacag iyo ardayda.', 'Fees: payments, invoices and expenses. Reports: attendance, finance and students.'],
    to: '/fees',
    steps: [
      ['Lacagaha → samee biilasha bisha oo diiwaangeli lacagaha la helay.', 'Fees → generate the month\'s invoices and record payments received.'],
      ['Warbixinno → dooro warbixinta, taariikhda, kadibna soo saar ama daabac.', 'Reports → pick a report and dates, then export or print.'],
      ['Lacagta ardayga: Waalidiinta → calaamadda boorsada ee magaca cunugga hortiisa ah. Dooro in biilka furanna sidaas loo beddelo.', 'A child\'s fee: Families → the wallet next to the child\'s name. Choose whether the open invoice changes too.'],
      ['Lacag si khaldan loo qoray: fur biilka, kadibna qalinka ku sax ama qashinka ku tirtir.', 'A payment written down wrong: open the invoice, then correct it with the pencil or remove it with the bin.'],
    ],
  },
  {
    id: 'a-families',
    role: 'admin',
    icon: UsersRound,
    title: ['Waalidiinta: beddel, ka saar, tirtir, soo celi', 'Families: edit, move, delete, restore'],
    intro: ['Waalidiinta → waalid kasta iyo carruurtiisa. Hawlahan waxaa sidoo kale laga heli karaa bogga ardayga.', 'Families → each parent with their children. The same actions are on the student\'s page.'],
    to: '/families',
    steps: [
      ['"Beddel" waxay furaysaa xogta waalidka. Isbeddelku wuxuu gaarayaa carruurtiisa oo dhan.', '"Edit" opens the parent\'s details. The change reaches all of their children.'],
      ['Labada fallaar ee cunugga hortiisa ah: ka saar waalidkan oo u wareeji waalid kale ama mid cusub. Lacagtiisa iyo xaadirintiisu ma lumaan.', 'The two arrows next to a child: move them to another parent or a new one. Fees and attendance are kept.'],
      ['Qashinka cunugga hortiisa ah wuxuu tirtiraa cunugga keliya. Kan kaarka hoostiisa ah wuxuu tirtiraa waalidka iyo carruurtiisa oo dhan.', 'The bin next to a child deletes that child only. The one at the bottom of the card deletes the parent with all children.'],
      ['"La tirtiray (Draft)" → "Soo celi" waxay soo celinaysaa wax walba: xaadirinta, lacagaha iyo waxbarashada.', '"Deleted (draft)" → "Restore" brings everything back: attendance, fees and learning.'],
    ],
  },
  {
    id: 'a-website',
    role: 'admin',
    icon: Globe,
    title: ['G. Website-ka (itqaanacademy.com)', 'G. The website (itqaanacademy.com)'],
    intro: ['Website-ka → ka beddel qoraallada, jadwalka, xeerarka, macallimiinta iyo sawirrada adigoon code taaban.', 'Website → change the text, schedule, rules, teachers and pictures without touching code.'],
    to: '/website',
    steps: [
      ['Bidixda ka dooro qaybta (tusaale "Jadwalka maalinta"), kadibna wax ka beddel. Liisaska: "Ku dar", fallaarta kor/hoos si loo kala horreysiiyo, qashinka si loo tirtiro.', 'Pick a section on the left (e.g. "Daily schedule") and edit it. Lists: "Add", the up/down arrows to reorder, the bin to remove.'],
      ['Sawir: "Beddel sawirka" → soo geli mid cusub (telefoonka ama kombiyuutarka) ama dooro mid hore. Sawirka si toos ah ayaa loo yareynayaa.', 'Pictures: "Change picture" → upload a new one (phone or computer) or pick an earlier one. It is resized automatically.'],
      ['Qayb kasta waad qarin kartaa ("Qaybtan ka muuji website-ka"). "Nidaamka & xeerarka" iyo "Sawirrada" way qarsoon yihiin ilaa aad shiddo.', 'Any section can be hidden ("Show this section on the website"). "Rules" and "Gallery" stay hidden until you switch them on.'],
      ['Taabo "Kaydi". Website-ku wuxuu muujinayaa isbeddelka hal daqiiqo gudaheed. Qof kale waxaad siin kartaa qaybta "Website-ka" bogga Shaqaalaha.', 'Press "Save". The website shows the change within a minute. Open the "Website" area for someone else on the Staff page.'],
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
  const { user, can } = useAuth()
  const isAdmin = user?.role === 'admin' || user?.role === 'manager'
  const [role, setRole] = useState<'teacher' | 'admin'>('teacher')
  const i = lang === 'so' ? 0 : 1
  // Only explain pages this person can open.
  const open = (to?: string) => {
    const item = to && NAV.flatMap((n) => n.items).find((n) => n.to === to.split('?')[0])
    return !item || can(item.permission)
  }
  const list = SECTIONS.filter((s) => s.role === role && open(s.to))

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
