/**
 * The 114 surahs: number, transliterated name, Arabic name and ayah count.
 * Used to validate ayah ranges (server) and to fill the surah pickers (web).
 */
export interface Surah {
  n: number
  name: string
  ar: string
  ayahs: number
}

export const SURAHS: readonly Surah[] = [
  { n: 1, name: "Al-Faatixa", ar: 'الفاتحة', ayahs: 7 },
  { n: 2, name: 'Al-Baqarah', ar: 'البقرة', ayahs: 286 },
  { n: 3, name: 'Aal-Cimraan', ar: 'آل عمران', ayahs: 200 },
  { n: 4, name: "An-Nisaa'", ar: 'النساء', ayahs: 176 },
  { n: 5, name: "Al-Maa'idah", ar: 'المائدة', ayahs: 120 },
  { n: 6, name: "Al-An'aam", ar: 'الأنعام', ayahs: 165 },
  { n: 7, name: "Al-A'raaf", ar: 'الأعراف', ayahs: 206 },
  { n: 8, name: 'Al-Anfaal', ar: 'الأنفال', ayahs: 75 },
  { n: 9, name: 'At-Tawbah', ar: 'التوبة', ayahs: 129 },
  { n: 10, name: 'Yuunus', ar: 'يونس', ayahs: 109 },
  { n: 11, name: 'Huud', ar: 'هود', ayahs: 123 },
  { n: 12, name: 'Yuusuf', ar: 'يوسف', ayahs: 111 },
  { n: 13, name: "Ar-Ra'd", ar: 'الرعد', ayahs: 43 },
  { n: 14, name: 'Ibraahiim', ar: 'إبراهيم', ayahs: 52 },
  { n: 15, name: 'Al-Xijr', ar: 'الحجر', ayahs: 99 },
  { n: 16, name: 'An-Naxl', ar: 'النحل', ayahs: 128 },
  { n: 17, name: "Al-Israa'", ar: 'الإسراء', ayahs: 111 },
  { n: 18, name: 'Al-Kahf', ar: 'الكهف', ayahs: 110 },
  { n: 19, name: 'Maryam', ar: 'مريم', ayahs: 98 },
  { n: 20, name: 'Dhaahaa', ar: 'طه', ayahs: 135 },
  { n: 21, name: "Al-Anbiyaa'", ar: 'الأنبياء', ayahs: 112 },
  { n: 22, name: 'Al-Xajj', ar: 'الحج', ayahs: 78 },
  { n: 23, name: "Al-Mu'minuun", ar: 'المؤمنون', ayahs: 118 },
  { n: 24, name: 'An-Nuur', ar: 'النور', ayahs: 64 },
  { n: 25, name: 'Al-Furqaan', ar: 'الفرقان', ayahs: 77 },
  { n: 26, name: "Ash-Shu'araa'", ar: 'الشعراء', ayahs: 227 },
  { n: 27, name: 'An-Naml', ar: 'النمل', ayahs: 93 },
  { n: 28, name: 'Al-Qasas', ar: 'القصص', ayahs: 88 },
  { n: 29, name: 'Al-Cankabuut', ar: 'العنكبوت', ayahs: 69 },
  { n: 30, name: 'Ar-Ruum', ar: 'الروم', ayahs: 60 },
  { n: 31, name: 'Luqmaan', ar: 'لقمان', ayahs: 34 },
  { n: 32, name: 'As-Sajdah', ar: 'السجدة', ayahs: 30 },
  { n: 33, name: 'Al-Axzaab', ar: 'الأحزاب', ayahs: 73 },
  { n: 34, name: "Saba'", ar: 'سبأ', ayahs: 54 },
  { n: 35, name: 'Faatir', ar: 'فاطر', ayahs: 45 },
  { n: 36, name: 'Yaasiin', ar: 'يس', ayahs: 83 },
  { n: 37, name: 'As-Saaffaat', ar: 'الصافات', ayahs: 182 },
  { n: 38, name: 'Saad', ar: 'ص', ayahs: 88 },
  { n: 39, name: 'Az-Zumar', ar: 'الزمر', ayahs: 75 },
  { n: 40, name: 'Gaafir', ar: 'غافر', ayahs: 85 },
  { n: 41, name: 'Fussilat', ar: 'فصلت', ayahs: 54 },
  { n: 42, name: 'Ash-Shuuraa', ar: 'الشورى', ayahs: 53 },
  { n: 43, name: 'Az-Zukhruf', ar: 'الزخرف', ayahs: 89 },
  { n: 44, name: 'Ad-Dukhaan', ar: 'الدخان', ayahs: 59 },
  { n: 45, name: 'Al-Jaathiyah', ar: 'الجاثية', ayahs: 37 },
  { n: 46, name: 'Al-Axqaaf', ar: 'الأحقاف', ayahs: 35 },
  { n: 47, name: 'Muxammad', ar: 'محمد', ayahs: 38 },
  { n: 48, name: 'Al-Fatx', ar: 'الفتح', ayahs: 29 },
  { n: 49, name: 'Al-Xujuraat', ar: 'الحجرات', ayahs: 18 },
  { n: 50, name: 'Qaaf', ar: 'ق', ayahs: 45 },
  { n: 51, name: 'Adh-Dhaariyaat', ar: 'الذاريات', ayahs: 60 },
  { n: 52, name: 'At-Tuur', ar: 'الطور', ayahs: 49 },
  { n: 53, name: 'An-Najm', ar: 'النجم', ayahs: 62 },
  { n: 54, name: 'Al-Qamar', ar: 'القمر', ayahs: 55 },
  { n: 55, name: 'Ar-Raxmaan', ar: 'الرحمن', ayahs: 78 },
  { n: 56, name: "Al-Waaqi'ah", ar: 'الواقعة', ayahs: 96 },
  { n: 57, name: 'Al-Xadiid', ar: 'الحديد', ayahs: 29 },
  { n: 58, name: 'Al-Mujaadalah', ar: 'المجادلة', ayahs: 22 },
  { n: 59, name: 'Al-Xashr', ar: 'الحشر', ayahs: 24 },
  { n: 60, name: 'Al-Mumtaxanah', ar: 'الممتحنة', ayahs: 13 },
  { n: 61, name: 'As-Saff', ar: 'الصف', ayahs: 14 },
  { n: 62, name: "Al-Jumu'ah", ar: 'الجمعة', ayahs: 11 },
  { n: 63, name: 'Al-Munaafiquun', ar: 'المنافقون', ayahs: 11 },
  { n: 64, name: 'At-Taghaabun', ar: 'التغابن', ayahs: 18 },
  { n: 65, name: 'At-Talaaq', ar: 'الطلاق', ayahs: 12 },
  { n: 66, name: 'At-Taxriim', ar: 'التحريم', ayahs: 12 },
  { n: 67, name: 'Al-Mulk', ar: 'الملك', ayahs: 30 },
  { n: 68, name: 'Al-Qalam', ar: 'القلم', ayahs: 52 },
  { n: 69, name: 'Al-Xaaqqah', ar: 'الحاقة', ayahs: 52 },
  { n: 70, name: "Al-Ma'aarij", ar: 'المعارج', ayahs: 44 },
  { n: 71, name: 'Nuux', ar: 'نوح', ayahs: 28 },
  { n: 72, name: 'Al-Jinn', ar: 'الجن', ayahs: 28 },
  { n: 73, name: 'Al-Muzzammil', ar: 'المزمل', ayahs: 20 },
  { n: 74, name: 'Al-Muddaththir', ar: 'المدثر', ayahs: 56 },
  { n: 75, name: 'Al-Qiyaamah', ar: 'القيامة', ayahs: 40 },
  { n: 76, name: 'Al-Insaan', ar: 'الإنسان', ayahs: 31 },
  { n: 77, name: 'Al-Mursalaat', ar: 'المرسلات', ayahs: 50 },
  { n: 78, name: "An-Naba'", ar: 'النبأ', ayahs: 40 },
  { n: 79, name: "An-Naazi'aat", ar: 'النازعات', ayahs: 46 },
  { n: 80, name: 'Cabasa', ar: 'عبس', ayahs: 42 },
  { n: 81, name: 'At-Takwiir', ar: 'التكوير', ayahs: 29 },
  { n: 82, name: 'Al-Infitaar', ar: 'الانفطار', ayahs: 19 },
  { n: 83, name: 'Al-Mutaffifiin', ar: 'المطففين', ayahs: 36 },
  { n: 84, name: 'Al-Inshiqaaq', ar: 'الانشقاق', ayahs: 25 },
  { n: 85, name: 'Al-Buruuj', ar: 'البروج', ayahs: 22 },
  { n: 86, name: 'At-Taariq', ar: 'الطارق', ayahs: 17 },
  { n: 87, name: "Al-A'laa", ar: 'الأعلى', ayahs: 19 },
  { n: 88, name: 'Al-Gaashiyah', ar: 'الغاشية', ayahs: 26 },
  { n: 89, name: 'Al-Fajr', ar: 'الفجر', ayahs: 30 },
  { n: 90, name: 'Al-Balad', ar: 'البلد', ayahs: 20 },
  { n: 91, name: 'Ash-Shams', ar: 'الشمس', ayahs: 15 },
  { n: 92, name: 'Al-Layl', ar: 'الليل', ayahs: 21 },
  { n: 93, name: 'Adh-Dhuxaa', ar: 'الضحى', ayahs: 11 },
  { n: 94, name: 'Ash-Sharx', ar: 'الشرح', ayahs: 8 },
  { n: 95, name: 'At-Tiin', ar: 'التين', ayahs: 8 },
  { n: 96, name: "Al-'Alaq", ar: 'العلق', ayahs: 19 },
  { n: 97, name: 'Al-Qadr', ar: 'القدر', ayahs: 5 },
  { n: 98, name: 'Al-Bayyinah', ar: 'البينة', ayahs: 8 },
  { n: 99, name: 'Az-Zalzalah', ar: 'الزلزلة', ayahs: 8 },
  { n: 100, name: "Al-'Aadiyaat", ar: 'العاديات', ayahs: 11 },
  { n: 101, name: "Al-Qaari'ah", ar: 'القارعة', ayahs: 11 },
  { n: 102, name: 'At-Takaathur', ar: 'التكاثر', ayahs: 8 },
  { n: 103, name: "Al-'Asr", ar: 'العصر', ayahs: 3 },
  { n: 104, name: 'Al-Humazah', ar: 'الهمزة', ayahs: 9 },
  { n: 105, name: 'Al-Fiil', ar: 'الفيل', ayahs: 5 },
  { n: 106, name: 'Quraysh', ar: 'قريش', ayahs: 4 },
  { n: 107, name: "Al-Maa'uun", ar: 'الماعون', ayahs: 7 },
  { n: 108, name: 'Al-Kawthar', ar: 'الكوثر', ayahs: 3 },
  { n: 109, name: 'Al-Kaafiruun', ar: 'الكافرون', ayahs: 6 },
  { n: 110, name: 'An-Nasr', ar: 'النصر', ayahs: 3 },
  { n: 111, name: 'Al-Masad', ar: 'المسد', ayahs: 5 },
  { n: 112, name: 'Al-Ikhlaas', ar: 'الإخلاص', ayahs: 4 },
  { n: 113, name: 'Al-Falaq', ar: 'الفلق', ayahs: 5 },
  { n: 114, name: 'An-Naas', ar: 'الناس', ayahs: 6 },
]

export const TOTAL_AYAHS = 6236

export function surahOf(n: number): Surah | undefined {
  return SURAHS[n - 1]
}

/** True when (surah, ayah) exists. */
export function validAyah(surah: number, ayah: number): boolean {
  const s = surahOf(surah)
  return !!s && Number.isInteger(ayah) && ayah >= 1 && ayah <= s.ayahs
}

/** Absolute ayah index (1..6236) — lets us compare/order two positions. */
export function ayahIndex(surah: number, ayah: number): number {
  let idx = 0
  for (let i = 0; i < surah - 1; i++) idx += SURAHS[i].ayahs
  return idx + ayah
}
