import { Eye, EyeOff, Lock, ShieldCheck, User as UserIcon } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Button } from '../components/ui'
import { api, ApiError } from '../lib/api'
import { useAuth } from '../lib/auth'
import { applyBrand, brand, isDefaultSchool, logoUrl, type Brand } from '../lib/brand'
import { SchoolName } from '../components/SchoolName'
import { useT } from '../lib/i18n'

type SchoolInfo = { name: string; nameAr: string; tagline: string; address: string; brand: Omit<Brand, 'name' | 'nameAr'> & { isDefault: boolean } }

export default function Login() {
  const { t, lang, setLang } = useT()
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [school, setSchool] = useState<SchoolInfo | null>(null)

  useEffect(() => {
    api
      .get<SchoolInfo>('/settings/public', { school: brand.code })
      .then((s) => {
        applyBrand(s.brand.isDefault ? null : { ...s.brand, name: s.name, nameAr: s.nameAr })
        setSchool(s)
      })
      .catch(() => {})
  }, [])

  /** This device belongs to another school now: back to the common sign-in page. */
  function forget() {
    applyBrand(null)
    setSchool(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      await login(username.trim(), password)
    } catch (err) {
      setError((err as ApiError).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-burgundy-950 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 25% 20%, #f9be58 0, transparent 40%), radial-gradient(circle at 80% 75%, #cf92a6 0, transparent 45%)',
          }}
        />
        <div
          aria-hidden
          className="absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full border-[40px] border-white/[0.03]"
        />
        <div className="relative flex items-center gap-3">
          <img src={logoUrl()} alt="" className="h-12 w-12 rounded-full border-2 border-amberGold-400 bg-white object-cover" />
          <div className="font-heading text-lg font-bold text-white">
            <SchoolName />
          </div>
        </div>
        <div className="relative max-w-md">
          <div className="mb-4 font-arabic text-4xl leading-snug text-amberGold-300">{school?.nameAr || brand.nameAr}</div>
          <h1 className="font-heading text-4xl font-bold leading-tight text-white">
            {lang === 'so' ? 'Nidaamka Maamulka Xanaanada & Waxbarashada' : 'Kindergarten & Madrasah Management'}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-cream-200/75">
            {lang === 'so'
              ? 'Diiwaangelinta ardayda, xaadirinta maalinlaha, lacagaha iyo warbixinnada — hal meel, si sugan.'
              : 'Enrollment, daily attendance, fees and reports — in one secure place.'}
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            {(lang === 'so' ? ['Aqoon', 'Akhlaaq', 'Tarbiyah'] : ['Knowledge', 'Character', 'Upbringing']).map((w) => (
              <span key={w} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-semibold text-cream-100">
                {w}
              </span>
            ))}
          </div>
        </div>
        <div className="relative text-xs text-cream-300/60">{isDefaultSchool() ? `${school?.name ?? 'Itqaan Academy'} · Suuq Liif, Madiino — Muqdisho` : [brand.name, school?.address].filter(Boolean).join(' · ')}</div>
      </div>

      {/* Form */}
      <div className="flex flex-col bg-cream-50">
        <div className="flex justify-end p-5">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-bold">
            {(['so', 'en'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`rounded-lg px-2.5 py-1.5 ${lang === l ? 'bg-burgundy-800 text-white' : 'text-slate-500'}`}
              >
                {l === 'so' ? 'Soomaali' : 'English'}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center px-5 pb-16">
          <form onSubmit={submit} className="w-full max-w-sm animate-fade-up">
            <img src={logoUrl()} alt={brand.name} className="mx-auto mb-5 h-20 w-20 rounded-full border-2 border-amberGold-400 bg-white object-cover shadow-card lg:hidden" />
            <h2 className="font-heading text-3xl font-bold text-charcoal-900">{t('login.title')}</h2>
            <p className="mt-1.5 text-sm text-slate-500">{t('login.subtitle')}</p>

            <div className="mt-8 space-y-4">
              {error && <Alert tone="red">{error}</Alert>}
              <div>
                <label htmlFor="username" className="label">
                  {t('login.username')}
                </label>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="username"
                    className="input pl-10"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>
              <div>
                <label htmlFor="password" className="label">
                  {t('login.password')}
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="password"
                    type={show ? 'text' : 'password'}
                    className="input px-10"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                    aria-label={show ? 'Hide password' : 'Show password'}
                  >
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" size="lg" loading={busy} className="w-full">
                {t('login.submit')}
              </Button>
            </div>
            <p className="mt-6 text-center text-xs text-slate-500">{t('login.forgot')}</p>
            {!isDefaultSchool() && (
              <p className="mt-2 text-center text-xs">
                <button type="button" className="font-semibold text-burgundy-800 hover:underline" onClick={forget}>{t('login.otherSchool', { name: brand.name })}</button>
              </p>
            )}
            <p className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5" /> {t('login.secure')}
            </p>
          </form>
        </div>
      </div>
    </div>
  )
}
