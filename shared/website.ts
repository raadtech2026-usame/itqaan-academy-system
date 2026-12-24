/**
 * Public website content (itqaanacademy.com), edited from the system's "Website" page.
 *
 * The system stores one JSON document (app_settings key 'website'); the public website fetches it from
 * GET /api/public/website and falls back to WEBSITE_DEFAULTS for anything missing.
 * WEBSITE_DEFAULTS is also copied into the website repo (src/content-defaults.json): keep both in step
 * with `npm run website:defaults`.
 *
 * Images are either a path on the website itself ("/images/hero.jpg") or "media:<id>", an image
 * uploaded through the system and served from GET /api/public/media/<id>. Videos (hero.video) use the
 * same two forms; an empty hero.video hides the video on the website.
 *
 * Every section title may mark words with *stars*; the website draws a coloured highlight under them.
 */

/** Largest video that can be uploaded (also enforced by the website_media table). */
export const VIDEO_MAX_BYTES = 30 * 1024 * 1024

export const WEBSITE_ICONS = [
  'book', 'heart', 'graduation', 'sparkles', 'volume', 'eye', 'gamepad', 'sunrise', 'coffee', 'bed',
  'bus', 'utensils', 'shield', 'clock', 'star', 'users', 'check', 'moon', 'sun', 'pencil',
] as const
export type WebsiteIcon = (typeof WEBSITE_ICONS)[number]

export interface WebsiteContent {
  seo: { title: string }
  brand: { name: string; nameAr: string; tagline: string }
  contact: {
    phone: string
    phoneAlt: string
    whatsapp: string
    email: string
    address: string
    area: string
    city: string
    hours: string
    days: string
    busArea: string
    mapUrl: string
  }
  topBar: { badge: string; note: string }
  hero: {
    badge: string
    title: string
    description: string
    image: string
    imageCaption: string
    imageCaptionSub: string
    video: string
    stats: { value: string; label: string }[]
  }
  about: {
    visible: boolean
    badge: string
    title: string
    paragraphs: string[]
    points: { title: string; text: string }[]
    image: string
    imageCaption: string
  }
  pillars: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { title: string; subtitle: string; description: string; badge: string; icon: WebsiteIcon }[]
  }
  curriculum: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { title: string; desc: string; highlights: string[]; icon: WebsiteIcon }[]
  }
  methods: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { title: string; desc: string; tag: string; icon: WebsiteIcon }[]
    image: string
    imageCaption: string
    imageTag: string
  }
  programs: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { age: string; stage: string; subjects: string[]; summary: string; goals: string[] }[]
    services: { label: string; value: string }[]
  }
  schedule: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { time: string; period: string; activity: string; desc: string; badge: string; icon: WebsiteIcon }[]
  }
  safety: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { title: string; desc: string; icon: WebsiteIcon }[]
    image: string
    imageCaption: string
    imageCaptionSub: string
  }
  rules: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { title: string; text: string }[]
  }
  teachers: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { name: string; role: string; experience: string; desc: string; specialty: string; photo: string }[]
  }
  gallery: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { image: string; caption: string }[]
  }
  enrollment: {
    visible: boolean
    badge: string
    title: string
    intro: string
    steps: { title: string; text: string }[]
    services: string[]
  }
  faq: {
    visible: boolean
    badge: string
    title: string
    intro: string
    items: { q: string; a: string }[]
  }
  contactSection: { badge: string; title: string; intro: string }
  footer: { about: string; quote: string; bottomLine: string }
}

export const WEBSITE_DEFAULTS: WebsiteContent = {
  seo: { title: 'Itqaan Academy | Dugsiga Barbaarinta & Aasaaska Carruurta' },
  brand: { name: 'ITQAAN ACADEMY', nameAr: 'أكاديمية إتقان', tagline: 'AKADEEMIYADDA ITQAAN' },
  contact: {
    phone: '+252 610 646 540',
    phoneAlt: '+252 610 646 550',
    whatsapp: '+252 610 646 540',
    email: '',
    address: 'Suuq Liif, Madiino — Muqdisho, Soomaaliya',
    area: 'Suuq Liif, Madiino',
    city: 'Muqdisho, Soomaaliya',
    hours: '7:00 AM – 4:00 PM',
    days: 'Sabti – Arbaco',
    busArea: 'Dagmada oo dhan',
    mapUrl: '',
  },
  topBar: {
    badge: 'Diiwaangelinta 2026 Waa Furan Tahay',
    note: 'Da’da 3–10 Sano • Suuq Liif, Madiino, Muqdisho',
  },
  hero: {
    badge: 'Akadeemiyad ku dhisan Aqoon, Akhlaaq iyo Tarbiyah',
    title: 'Dhisidda Mustaqbalka Ilmahaaga Iyadoo Loo Marayo *Aqoon*, *Akhlaaq* iyo *Tarbiyah*.',
    description:
      'Itqaan Academy waa xarun waxbarasho oo casri ah oo u heellan carruurta da’doodu u dhexeyso 3 ilaa 10 sano. Waxaan si dhammaystiran isugu xirnaa barashada Qur’aanka kariimka, aadaabta Islaamka, culuunta maadiga ah (Af-Soomaali, English, Xisaab), iyo barbaarinta shakhsiyad toosan.',
    image: '/images/hero-islamic-learning.jpg',
    imageCaption: 'Deegaan Aamin & Islaami ah',
    imageCaptionSub: 'Qur’aan, Tajwiid, Salaad & Daryeel Joogto ah',
    video: '/videos/hero.mp4',
    stats: [
      { value: '3 – 10', label: 'Sano (Da’da Ardayda)' },
      { value: '7am – 4pm', label: 'Jadwal Daryeel Buuxa' },
      { value: 'Diin & Maadi', label: 'Manhaj Dhammaystiran' },
    ],
  },
  about: {
    visible: true,
    badge: 'Nagu Saabsan • About Itqaan',
    title: 'Barbaarinta Ugu Horreysa Ee Ilmahaaga — Sal Dhigga Noloshiisa',
    paragraphs: [
      'Itqaan Academy waxaa loo aasaasay in ay buuxiso baahida weyn ee waalidiinta Muqdisho u qabaan goob waxbarasho oo carruurtooda (3–10 sano) si daryeel leh ugu dhisaysa aqoonta diiniga ah iyo maadiga ah iyada oo aan midna laga tegin.',
      'Waxaan aaminsannahay in sannadaha hore ee carruurnimadu yihiin xilliga ugu qaalisan ee la dhiso caqliga, dabeecadda iyo ixtiraamka ilmaha. Sidaas darteed, waxaan bixinnaa jawi nabad ah, farxad leh, oo macallimiin khibrad u leh carruurta ay ku wehelinayaan tillaabo kasta.',
    ],
    points: [
      { title: 'Macallimiin u tababaran', text: 'barbaarinta carruurta iyo higgaadda Qur’aanka.' },
      { title: 'Jadwal buuxa (7am - 4pm)', text: 'oo daryeelaya waxbarashada, cuntada iyo hurdada.' },
      { title: 'Xiriir joogto ah', text: 'oo lala yeesho waalidka iyo warbixinno asbuucli ah.' },
      { title: 'Gaadiid nabad ah', text: 'oo guri-ilaa-dugsi ah oo leh kormeerayaal gaar ah.' },
    ],
    image: '/images/about-islamic-academy.jpg',
    imageCaption: 'AKADEEMIYADDA ITQAAN',
  },
  pillars: {
    visible: true,
    badge: 'Falsafadda Waxbarashada',
    title: 'Saddexda Tiir: Diin + Maadi + Tarbiyah',
    intro:
      'Waxbarashadu ma aha buug kaliya; waa dhisidda shakhsiyad Muslim ah oo xog-ogaal ah, kalsooni leh, oo anfacda qoyska iyo bulshada.',
    items: [
      {
        title: 'Diin',
        subtitle: 'Barashada Qur’aanka & Salaadda',
        description:
          'Xifdinta Qur’aanka kariimka oo tajwiid sax ah leh, barashada salaadda ficil ahaan, ducooyinka maalinlaha ah, iyo aadaabta suubban ee Islaamka.',
        badge: 'Aasaaska Ruuxiga ah',
        icon: 'book',
      },
      {
        title: 'Maadi',
        subtitle: 'Xisaab, Luqado & Saynis',
        description:
          'Dhisidda garaadka maskaxda iyadoo la barayo Af-Soomaaliga, English-ka casriga ah, aasaaska xisaabta iyo aqoonta guud si ilmaha loogu diyaariyo dugsi sare.',
        badge: 'Garaadka & Maskaxda',
        icon: 'graduation',
      },
      {
        title: 'Tarbiyah',
        subtitle: 'Akhlaaq & Barbaarin Toosan',
        description:
          'Ku barbaarin asluub wanaagsan, daacadnimo, xishood, naxariis, ixtiraamka waalidiinta, iyo dhisidda shakhsiyad adag oo isku kalsoon.',
        badge: 'Dhaqanka & Asluubta',
        icon: 'heart',
      },
    ],
  },
  curriculum: {
    visible: true,
    badge: 'Waxyaabaha Ilmahaagu Baranaayo',
    title: 'Culuunta & Xirfadaha Aasaasiga ah',
    intro: 'Qorshe waxbarasho oo habaysan oo u sahlaya ilmaha inuu maalin kasta helo cilmi cusub oo dhinacyo badan taabanaya.',
    items: [
      {
        title: "Qur'aanka Kariimka & Higgaadda",
        desc: 'Barashada xarfaha Carabiga ee saxda ah (Mucallimul Qiraa’ah), higgaadda, tajwiidka iyo xifdinta suuradaha barakaysan ee Juz Camma.',
        highlights: ['Higgaad sax ah', 'Tajwiid aasaasi ah', 'Xifdinta Juz Camma', 'Codad qurux badan'],
        icon: 'book',
      },
      {
        title: 'Aadaabta & Tarbiyada Islaamka',
        desc: 'Barashada aadaabta cuntada, hurdada, socodka, barashada salaadda iyo weesada saxda ah, iyo ku tababarka jacaylka Alle iyo Nabiga (NNKH).',
        highlights: ['Barashada Salaadda', 'Ducooyinka Maalinlaha', 'Aadaabta Masjidka', 'Ixtiraamka Waalidka'],
        icon: 'heart',
      },
      {
        title: 'Luqadaha & Akhriska Casriga',
        desc: 'Kobcinta akhriska iyo qoraalka Af-Soomaaliga hooyo oo ay weheliso barashada aasaaska luqadda English-ka si ilmahaagu labada luqadoodba ugu hadlo.',
        highlights: ['Af-Soomaali qoran & afka', 'English Vocabulary', 'Sheekooyin carruureed', 'Dhawaaq sax ah'],
        icon: 'volume',
      },
      {
        title: 'Xisaabta & Caqliga Fudud',
        desc: 'Barashada tirinta, isku-darka, ka-jarka, kala-soocidda qaababka iyo cabbirrada, iyadoo loo marayo habab macquul ah oo maskaxda furaya.',
        highlights: ['Tirinta & Lambarrada', 'Qaababka & Midabbada', 'Xujooyinka Caqliga', 'Isku-dar & Ka-jar'],
        icon: 'sparkles',
      },
    ],
  },
  methods: {
    visible: true,
    badge: 'Habka Waxbaridda Casriga ah',
    title: 'Maqal • Muuqaal • Ciyaar',
    intro:
      'Carruurtu isku si wax uma bartaan; qaar waxay wax ku fahmaan codka, qaar sawirrada, qaarna marka ay gacanta ku qabtaan. Manhajka Itqaan wuxuu isku xirayaa saddexda hab si ilmo kasta u helo fursad uu ku iftiimo.',
    items: [
      {
        title: 'Maqal (Auditory Learning)',
        desc: 'Dhageysiga codadka xarfaha, qiraa’ada Qur’aanka, sheekooyin xikmadaysan, iyo ducooyin lagu celceliyo si ay ugu qotomaan xusuusta ilmaha.',
        tag: 'Cod & Xusuus',
        icon: 'volume',
      },
      {
        title: 'Muuqaal (Visual Learning)',
        desc: 'Sawirro midabyo leh, kaararka xarfaha (Flashcards), jaantusyo indhaha soo jiita, iyo buugaag sawiraysan oo fududeeya fahamka ilmaha.',
        tag: 'Sawirro & Kaarar',
        icon: 'eye',
      },
      {
        title: 'Ciyaar (Play-Based Learning)',
        desc: 'Ciyaaro xisaabeed, farshaxan, dhisidda xujooyinka (puzzles), iyo dhaqdhaqaaq firfircoon oo ilmaha u horseeda inuu farxad iyo kalsooni ku barto.',
        tag: 'Hal-abuur & Ciyaar',
        icon: 'gamepad',
      },
    ],
    image: '/images/sheikh-with-students.jpg',
    imageCaption: 'Barashada Qur’aanka & Tarbiyada Toosan',
    imageTag: '100% Deegaan Islaami ah',
  },
  programs: {
    visible: true,
    badge: 'Heerarka Da’da (3 – 10 Sano)',
    title: 'Barnaamijyada Waxbarasho Ee Da’ Walba',
    intro: 'Marxalad kasta oo ilmahaagu maro waxay leedahay qorshe manhaj oo si taxadar leh loogu habeeyay garaadkiisa iyo awoodda garashadiisa.',
    items: [
      {
        age: "Da'da 3 – 6 Sano",
        stage: 'Xannaano & Aasaas (Preschool / KG)',
        subjects: ['Xannaano', 'Alif', 'Midab', 'Tirada', 'Ciyaaro'],
        summary:
          'Marxaladda bilowga ah ee lagu beero jacaylka waxbarashada iyadoo loo marayo ciyaar, daryeel naxariis leh, garashada xarfaha, iyo aqoonsiga midabada.',
        goals: [
          'Ku dhawaaqista xarfaha Alifka iyo garashada codadka',
          'Kala soocidda midabada aasaasiga ah iyo tirada 1–20',
          'Ciyaaro gacmaha iyo maskaxda isku xira (Fine Motor Skills)',
          'Barashada wada-shaqeynta iyo dhex-galka asxaabta cusub',
        ],
      },
      {
        age: "Da'da 6 – 7 Sano",
        stage: 'Fasalka 1-aad (Higgaad & Akhris)',
        subjects: ['Mucallimul Qiraa’ah', 'Higgaad', 'Akhris'],
        summary:
          'Barashada aasaaska akhriska saxda ah, kala-saarista shaqallada iyo shibbanayaasha Carabiga, iyo tillaabooyinka hore ee qoraalka madaxa-bannaan.',
        goals: [
          'Akhrinta erayo fudud oo carabi iyo soomaali ah',
          'Higgaadda toosan ee buugga Mucallimul Qiraa’ah',
          'Qurxinta qoraalka farta iyo layliyo maalinle ah',
          'Fahamka xarfaha isku xiran iyo kuwa kala gooni ah',
        ],
      },
      {
        age: "Da'da 7 – 8 Sano",
        stage: 'Fasalka 2-aad (Qur’aan & Salaad)',
        subjects: ["Barashada iyo xifdinta Qur'aanka", 'Salaada'],
        summary:
          'Xifdinta suuradaha Qur’aanka kariimka oo tajwiid ku dheehan yahay iyo ku tababaridda salaadda waajibaadkeeda, weesada iyo aadaabta masjidka.',
        goals: [
          'Xifdinta suuradaha ugu dambeeya ee Juz Camma',
          'Ku celcelinta weesada iyo salaadda ficil ahaan maalin kasta',
          'Barashada ducooyinka subaxda, galabta iyo cuntada',
          'Ku xirnaanta masjidka iyo dabeecadaha suubban',
        ],
      },
      {
        age: "Da'da 8 – 9 Sano",
        stage: 'Fasalka 3-aad (Qur’aan, Somali, Xisaab, Tarbiyah)',
        subjects: ["Qur'aan", 'Somali', 'Xisaab', 'Tarbiyah'],
        summary:
          'Kobcinta akhriska iyo qoraalka Af-Soomaaliga, xisaabinta tirooyinka ballaaran, sii wadista xifdinta Qur’aanka, iyo adkeynta tarbiyada.',
        goals: [
          'Sii wadista xifdinta iyo ku celcelinta subaca Qur’aanka',
          'Xisaabta aasaasiga ah: Isku-dar, ka-jar, iyo bilowga dhufo',
          'Qorista jumlado madax-bannaan oo Af-Soomaali ah',
          'Barashada qisooyinka Nabiyada iyo asxaabta',
        ],
      },
      {
        age: "Da'da 9 – 10 Sano",
        stage: 'Fasalka 4-aad (Qur’aan, Luqado & Saynis Guud)',
        subjects: ["Qur'aan", 'Somali', 'English', 'Xisaab', 'Aqoon Guud'],
        summary:
          'Isku-dhafka cilmiga diiniga iyo maadiga heerkiisa sare ee dugsiga hoose, iyadoo ardayga loo diyaarinayo dugsiga dhexe isagoo kalsooni buuxda qaba.',
        goals: [
          'Qur’aan xifdi leh iyo fahamka micnaha guud ee aayadaha',
          'Aasaaska luqadda English-ka (Vocabulary & Grammar fudud)',
          'Xallinta su’aalaha xisaabta iyo caqliga (Word Problems)',
          'Aqoonta guud: Sayniska dabiiciga ah, deegaanka iyo caafimaadka',
        ],
      },
    ],
    services: [
      { label: 'Saacadaha', value: '7:00 AM – 4:00 PM' },
      { label: 'Gaadiidka Baska', value: 'Guri-ilaa-dugsi' },
      { label: 'Cuntada', value: 'Quraac & Qado Nadiif ah' },
      { label: 'Hurdo / Qayluulo', value: 'Qol gaar ah oo nadiif ah' },
    ],
  },
  schedule: {
    visible: true,
    badge: 'Jadwalka Maalinta Ilmaha',
    title: 'Maalin Buuxda oo Qorshaysan (7:00 AM – 4:00 PM)',
    intro: 'Ilmahaagu wuxuu ku jiraa deegaan si nidaamsan isugu xiraya waxbarasho tayo leh, nafaqo caafimaad, cibaado iyo nasasho.',
    items: [
      {
        time: '07:00 AM – 09:30 AM',
        period: 'Subax',
        activity: 'Waxbarasho & Soo Dhoweyn',
        desc: 'Soo dhoweynta ardayda, ducooyinka subaxnimo, iyo bilowga casharrada ugu muhiimsan ee Qur’aanka iyo Higgaadda xilliga maskaxdu ugu firfircoon tahay.',
        badge: 'Bilaabasho Firfircoon',
        icon: 'sunrise',
      },
      {
        time: '09:30 AM – 10:30 AM',
        period: 'Nasasho',
        activity: 'Quraac & Ciyaar',
        desc: 'Quraac caafimaad leh oo nadiif ah oo ay weheliso ciyaar xor ah iyo nasasho garoonka si ardaydu u helaan tamar cusub iyo is-dhexgal asxaabeed.',
        badge: 'Nafaqo & Dhaqdhaqaaq',
        icon: 'coffee',
      },
      {
        time: '10:30 AM – 12:30 PM',
        period: 'Waxbarasho',
        activity: 'Subac & Maaddooyin Maadi ah',
        desc: 'Subaca Qur’aanka kariimka, casharrada maadiga ah (Af-Soomaali, Xisaab, English), iyo layliyo gacanta ah oo kooxeed fasalka dhexdiisa.',
        badge: 'Diin & Maadi',
        icon: 'book',
      },
      {
        time: '12:30 PM – 02:00 PM',
        period: 'Nasasho',
        activity: 'Salaad, Qado & Hurdo (Qayluulo)',
        desc: 'Tukashada salaadda Duhur, qado macaan oo nafaqo leh, iyo hurdo kooban (Qayluulo) oo soo celisa degganaanta iyo awoodda ilmaha.',
        badge: 'Salaad, Qado & Nasasho',
        icon: 'bed',
      },
      {
        time: '02:00 PM – 03:30 PM',
        period: 'Hurdada ka dib',
        activity: 'Adkaar & Akhris',
        desc: 'Toosidda hurdada, adkaarta galabnimo, akhris sheekooyin tarbiyeed ah, fanka, iyo hawlo hal-abuur leh oo xiiso gaar ah leh.',
        badge: 'Adkaar & Hal-abuur',
        icon: 'heart',
      },
      {
        time: '03:30 PM – 04:00 PM',
        period: 'Ka dib',
        activity: 'Guri ku Noqoshada',
        desc: 'Ururinta boorsooyinka, xaqiijinta nadaafadda iyo badbaadada ilmaha, iyo u gelbinta basaska dugsiga si nabad ah loogu celiyo guryahooda.',
        badge: 'Gelbin & Badbaado',
        icon: 'bus',
      },
    ],
  },
  safety: {
    visible: true,
    badge: 'Badbaadada & Daryeelka',
    title: 'Caafimaad, Cunto Nafaqo leh & Badbaado Buuxda',
    intro:
      'Badbaadada ilmahaaga ayaa ah mudnaantayada koowaad. Waxaan abuurnay deegaan nadaafaddiisu heer sareyso oo carruurtu ku dareemaan nabadgelyo iyo daryeel la mid ah midka qoyskooda.',
    items: [
      {
        title: 'Cunto Caafimaad leh (Nutrition)',
        desc: 'Quraac iyo Qado maalinle ah oo nadiif ah, nafaqo leh, lagana kormeero jikada dugsiga si ilmo kasta u helo awood uu wax ku barto.',
        icon: 'utensils',
      },
      {
        title: 'Hurdo & Nasasho Nadiif ah (Rest)',
        desc: 'Qol gaar ah oo hurdo oo leh sariiro nadiif ah iyo hawo fiican, si ilmaha loogu helo qayluulo nabad leh oo ka ilaalisa daalka maalinlaha ah.',
        icon: 'bed',
      },
      {
        title: 'Nadaafad & Kormeer Caafimaad (Hygiene)',
        desc: 'Gacmo-dhaqasho joogto ah, fasallo nadiif ah, jeermis-dilid maalin kasta ah, iyo daryeel degdeg ah haddii ilmahaagu dareemo xoogaa xanuun ah.',
        icon: 'shield',
      },
      {
        title: 'Gaadiid Aamin ah (Transportation)',
        desc: 'Basas qalabaysan oo leh shaqaale kormeerayaal ah oo ilmaha guriga hortiisa ka qaada, gacantana ugu celiya waalidka aroor iyo galab.',
        icon: 'bus',
      },
    ],
    image: '/images/quran-study-madrasa.jpg',
    imageCaption: 'Kormeer & Daryeel Joogto ah',
    imageCaptionSub: 'Deegaan nadaafaddiisu sarrayso oo ku habboon barbaarinta toosan',
  },
  rules: {
    visible: false,
    badge: 'Nidaamka Dugsiga',
    title: 'Xeerarka & Nidaamka Akadeemiyadda',
    intro: 'Qodobbadan waxay naga caawinayaan in ilmo kasta helo jawi nidaamsan, nabad ah oo waxbarasho ku habboon.',
    items: [
      { title: 'Waqtiga imaanshaha', text: 'Ardaygu wuxuu soo gaaraa dugsiga ka hor 7:00 subaxnimo.' },
      { title: 'Maqnaanshaha', text: 'Haddii ilmuhu maqnaanayo, waalidku wuxuu horay u soo wargelinayaa xafiiska.' },
      { title: 'Labiska', text: 'Ardaygu wuxuu xiranayaa labiska dugsiga oo nadiif ah maalin kasta.' },
    ],
  },
  teachers: {
    visible: true,
    badge: 'Kooxda & Macallimiinta',
    title: 'Gacmo Aamin ah oo Carruurta Jecel',
    intro: 'Macallimiinteenu waxay leeyihiin khibrad, sabir iyo jacayl ay ugu adeegaan ilmahaaga si uu waxbarashada u jeclaado.',
    items: [
      {
        name: 'Maryan',
        role: 'Maamulka (Directress)',
        experience: 'Hogaanka & Kormeerka Guud',
        desc: 'Maryan waxay maamushaa hannaanka waxbarasho, tayada manhajka, iyo xiriirka tooska ah ee waalidiinta si loo hubiyo deegaan aamin ah.',
        specialty: 'Hogaanka & Daryeelka',
        photo: '',
      },
      {
        name: 'Bushro',
        role: 'Macallimad',
        experience: '3 Sano Khibrad',
        desc: 'Khabiirad ku xeeldheer barbaarinta marxaladaha hore ee xannaanada, higgaadda codadka xarfaha, iyo dhisidda jacaylka akhriska.',
        specialty: 'Higgaad & Xannaano',
        photo: '',
      },
      {
        name: 'Bahjo',
        role: 'Macallimad',
        experience: '5 Sano Khibrad',
        desc: 'Macallimad khibrad weyn u leh xifdinta Qur’aanka kariimka ah, tajwiidka saxda ah, iyo ku tababaridda carruurta salaadda iyo aadaabta.',
        specialty: 'Qur’aan & Tajwiid',
        photo: '',
      },
      {
        name: 'Ruqiyo',
        role: 'Macallimad',
        experience: '3 Sano Khibrad',
        desc: 'Ku takhasustay baridda xisaabta carruurta, fanka gacanta, iyo luqadaha iyadoo adeegsanaysa habka ciyaarta iyo hal-abuurka casriga ah.',
        specialty: 'Xisaab & Ciyaaraha Waxbarashada',
        photo: '',
      },
    ],
  },
  gallery: {
    visible: false,
    badge: 'Sawirrada Dugsiga',
    title: 'Maalmaha Itqaan Academy',
    intro: 'Sawirro laga qaaday fasallada, dhaqdhaqaaqa iyo munaasabadaha dugsiga.',
    items: [],
  },
  enrollment: {
    visible: true,
    badge: 'Diiwaangelinta Ardayda',
    title: 'Ku Soo Biir Qoyska ITQAAN Academy',
    intro: 'Waxaan kugu soo dhoweynaynaa gacmo furan. Diiwaangelintu waa mid fudud oo hufan.',
    steps: [
      { title: 'Gudbi Xogta Ilmaha', text: 'Buuxi foomka diiwaangelinta ama toos noogala soo xiriir WhatsApp.' },
      { title: 'Booqashada Xarunta & Qiimeynta', text: 'Soo booqo xarunteena si aad u aragto fasallada, macallimiintana ula kulanto.' },
      { title: 'Xaqiijinta Booska & Bilowga', text: 'Waxaa la diyaarinayaa baska ilmaha iyo agabkiisa waxbarasho si uu u bilaabo.' },
    ],
    services: [
      'Waxbarasho tayo leh oo isugu jirta Diin iyo Maadi',
      'Quraac iyo Qado nafaqo leh maalin kasta',
      'Gaadiid aamin ah oo guri-ilaa-dugsi ah',
      'Kormeer caafimaad iyo qol gaar ah oo nasasho ah',
    ],
  },
  faq: {
    visible: true,
    badge: 'Su’aalaha Waalidiinta',
    title: 'Su’aalaha Inta Badan La Isweydiiyo',
    intro: 'Jawaabaha su’aalaha ugu muhiimsan ee waalidiintu naga weydiiyaan nidaamka Itqaan.',
    items: [
      {
        q: 'Waa maxay waqtiyada shaqada ee Itqaan Academy?',
        a: 'Akadeemiyadu waxay shaqaysaa Sabti ilaa Arbaco laga bilaabo 7:00 AM subaxnimo ilaa 4:00 PM galabnimo. Waa jadwal buuxa oo waalidiinta u fududeynaya inay shaqadooda qabsadaan iyagoo ku kalsoon daryeelka ilmahooda.',
      },
      {
        q: 'Da’ intee le’eg ayaad aqbashaan?',
        a: 'Waxaan qaabilnaa carruurta da’doodu u dhexeyso 3 ilaa 10 sano jir, waxaana loo qaybiyaa fasallo yaryar oo ku habboon garaadkooda iyo marxaladda korriineed ee ay joogaan.',
      },
      {
        q: 'Sidee loo xaqiijiyaa badbaadada iyo nadaafadda ilmaha?',
        a: 'Iskuulku wuxuu leeyahay kormeer joogto ah, goobo hurdo oo nadaafadoodu heer sareyso, shaqaale daryeel oo gaar ah, iyo basas leh kormeerayaal ilmaha gacanta ku wareejiya waalidka.',
      },
      {
        q: 'Sidee u shaqeeyaa adeegga gaadiidka baska?',
        a: 'Basaska akadeemiyadu waxay carruurta ka soo qaadaan albaabka gurigooda aroortii, galabtiina isla albaabka guriga ayay ku celiyaan iyagoo ay weheliyaan shaqaale kormeerayaal ah oo daryeelaya badbaadadooda.',
      },
      {
        q: 'Sidee loo diiwaangeliyaa ilmaha cusub?',
        a: 'Waalidku wuxuu ku diiwaangelin karaa ilmihiisa isagoo buuxiya foomka diiwaangelinta ee website-ka ama toos ula xiriira xafiiska maamulka WhatsApp ama taleefan si loo qabto ballan booqasho.',
      },
      {
        q: 'Halkee ayay ku taallaa xarunta Itqaan Academy?',
        a: 'Waxaan ku naallaa Suuq Liif, Madiino — Muqdisho, Soomaaliya. Waxaad nagala soo xiriiri kartaa taleefannada: +252 610 646 540 ama +252 610 646 550.',
      },
    ],
  },
  contactSection: {
    badge: 'Nala Soo Xiriir',
    title: 'Booqo Xarunta ITQAAN Academy',
    intro:
      'Albaabadayadu mar walba way u furan yihiin waalidiinta raba inay indhahooda ku arkaan fasallada, nadaafadda, iyo jawiga waxbarasho ee carruurtooda.',
  },
  footer: {
    about:
      'Xarun waxbarasho iyo barbaarineed oo casri ah oo ku taalla Suuq Liif, Madiino, Muqdisho. Waxaan dhisnaa aqoonta, akhlaaqda iyo kalsoonida carruurta da’doodu u dhexeyso 3 ilaa 10 sano.',
    quote: 'Ilmahaaga ku barbaarinaya aqoon, akhlaaq iyo tarbiyah',
    bottomLine: 'Diin • Maadi • Tarbiyah | Suuq Liif, Madiino, Muqdisho',
  },
}

type Plain = Record<string, unknown>
const isPlain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Lays stored content over the defaults: objects merge key by key, arrays and values replace, and a
 * stored value of the wrong type is ignored. Unknown keys are dropped, so the result always has the
 * shape of WEBSITE_DEFAULTS.
 */
export function mergeWebsite(stored: unknown, defaults: WebsiteContent = WEBSITE_DEFAULTS): WebsiteContent {
  const walk = (base: unknown, over: unknown): unknown => {
    if (isPlain(base)) {
      const out: Plain = {}
      const src = isPlain(over) ? over : {}
      for (const k of Object.keys(base)) out[k] = walk(base[k], src[k])
      return out
    }
    if (Array.isArray(base)) return Array.isArray(over) ? over : base
    if (over === undefined || over === null || typeof over !== typeof base) return base
    return over
  }
  return walk(defaults, stored) as WebsiteContent
}

/** "media:12" → 12, anything else → null. */
export function mediaId(ref: string): number | null {
  const m = /^media:(\d+)$/.exec(ref)
  return m ? Number(m[1]) : null
}
