import { Camera, ImagePlus, Trash2, ZoomIn } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ApiError } from '../lib/api'
import { useT } from '../lib/i18n'
import { removePhoto, uploadPhoto, useHasPhoto, usePhoto, type NewPhoto } from '../lib/photos'
import { useToast } from '../lib/toast'
import { Alert, Avatar, Button, Modal } from './ui'

/** Size of the square the picture is moved in (px on screen). */
const BOX = 264

const load = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('bad image'))
    i.src = URL.createObjectURL(file)
  })

/** Choose or take a picture, then move and zoom it so the face fills the circle. */
export function PhotoEditor({ title, canRemove, preview, onSave, onRemove, onClose }: {
  title: string
  canRemove: boolean
  preview: React.ReactNode
  onSave: (p: NewPhoto) => Promise<void> | void
  onRemove: () => Promise<void> | void
  onClose: () => void
}) {
  const { t } = useT()
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const pick = useRef<HTMLInputElement>(null)
  const shoot = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.src) }, [img])

  const scale = img ? (BOX / Math.min(img.naturalWidth, img.naturalHeight)) * zoom : 1
  /** The picture always covers the whole square. */
  const clamp = (x: number, y: number, s: number, i = img!) => ({
    x: Math.min(0, Math.max(BOX - i.naturalWidth * s, x)),
    y: Math.min(0, Math.max(BOX - i.naturalHeight * s, y)),
  })

  async function choose(files: FileList | null) {
    const f = files?.[0]
    if (!f) return
    setError(null)
    try {
      const i = await load(f)
      const s = BOX / Math.min(i.naturalWidth, i.naturalHeight)
      setImg(i)
      setZoom(1)
      // Centred; in a tall picture the face is usually above the middle.
      setPos(clamp((BOX - i.naturalWidth * s) / 2, (BOX - i.naturalHeight * s) * 0.3, s, i))
    } catch {
      setError(t('photo.bad'))
    }
  }
  function zoomTo(z: number) {
    const s = (scale / zoom) * z
    const c = BOX / 2
    setPos(clamp(c - ((c - pos.x) / scale) * s, c - ((c - pos.y) / scale) * s, s))
    setZoom(z)
  }
  const move = (e: PointerEvent) => {
    if (!drag.current) return
    const { x, y } = drag.current
    drag.current = { x: e.clientX, y: e.clientY }
    setPos((p) => clamp(p.x + e.clientX - x, p.y + e.clientY - y, scale))
  }
  const cut = (size: number, quality: number) => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size, size)
    ctx.imageSmoothingQuality = 'high'
    const k = size / BOX
    ctx.drawImage(img!, pos.x * k, pos.y * k, img!.naturalWidth * scale * k, img!.naturalHeight * scale * k)
    return c.toDataURL('image/jpeg', quality)
  }
  async function run(f: () => Promise<void> | void) {
    setBusy(true)
    setError(null)
    try {
      await f()
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('common.error'))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={title}
      footer={
        <>
          {canRemove && !img && <Button variant="secondary" className="mr-auto text-red-600" icon={<Trash2 className="h-4 w-4" />} disabled={busy} onClick={() => window.confirm(t('photo.removeConfirm')) && run(onRemove)}>{t('photo.remove')}</Button>}
          <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
          <Button disabled={!img} loading={busy} onClick={() => run(() => onSave({ photo: cut(640, 0.85), thumb: cut(128, 0.8) }))}>{t('common.save')}</Button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        {error && <div className="w-full"><Alert tone="red">{error}</Alert></div>}
        {img ? (
          <>
            <div
              className="relative touch-none cursor-move select-none overflow-hidden rounded-2xl bg-slate-100"
              style={{ width: BOX, height: BOX }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY } }}
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
            >
              <img src={img.src} alt="" draggable={false} className="absolute left-0 top-0 max-w-none origin-top-left" style={{ width: img.naturalWidth * scale, height: img.naturalHeight * scale, transform: `translate(${pos.x}px, ${pos.y}px)` }} />
              <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white" style={{ boxShadow: '0 0 0 200px rgba(255,255,255,.55)' }} />
            </div>
            <label className="flex w-full max-w-[264px] items-center gap-3 text-slate-500">
              <ZoomIn className="h-4 w-4 shrink-0" />
              <input type="range" min={1} max={4} step={0.02} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label={t('photo.zoom')} className="w-full accent-burgundy-800" />
            </label>
            <p className="text-center text-xs text-slate-500">{t('photo.moveHint')}</p>
          </>
        ) : (
          preview
        )}
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="secondary" size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => pick.current?.click()}>{t('photo.choose')}</Button>
          <Button variant="secondary" size="sm" icon={<Camera className="h-4 w-4" />} onClick={() => shoot.current?.click()}>{t('photo.take')}</Button>
        </div>
        <input ref={pick} type="file" accept="image/*" className="hidden" data-photo="pick" onChange={(e) => { choose(e.target.files); e.target.value = '' }} />
        <input ref={shoot} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { choose(e.target.files); e.target.value = '' }} />
      </div>
    </Modal>
  )
}

function Large({ id, name }: { id: number; name: string }) {
  const url = usePhoto(id, 'photo')
  return url ? <img src={url} alt={name} className="h-64 w-64 rounded-2xl object-cover" /> : <Avatar name={name} size="xl" />
}

/** A saved student's picture that can be opened, added or changed where it is shown. */
export function EditablePhoto({ id, name, size, tone }: { id: number; name: string; size: 'sm' | 'lg' | 'xl'; tone?: 'burgundy' | 'amber' }) {
  const { t } = useT()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const has = Boolean(useHasPhoto(id))
  const label = `${has ? t('photo.change') : t('photo.add')}: ${name}`
  return (
    <span onClick={(e) => e.stopPropagation()}>
      <button type="button" className="group relative block rounded-full" title={label} aria-label={label} onClick={() => setOpen(true)}>
        <Avatar name={name} student={id} size={size} tone={tone} />
        <span className={`no-print absolute -bottom-0.5 -right-0.5 flex items-center justify-center rounded-full border border-white bg-burgundy-800 text-white ${size === 'sm' ? `h-4 w-4 ${has ? 'hidden group-hover:flex' : ''}` : 'h-6 w-6'}`}>
          <Camera className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
        </span>
      </button>
      {open && (
        <PhotoEditor
          title={`${t('photo.title')} — ${name}`}
          canRemove={has}
          preview={<Large id={id} name={name} />}
          onSave={async (p) => { await uploadPhoto(id, p); toast(t('photo.saved')) }}
          onRemove={async () => { await removePhoto(id); toast(t('photo.removed')) }}
          onClose={() => setOpen(false)}
        />
      )}
    </span>
  )
}

/** The picture on the enrollment form: kept with the form until the child is saved. */
export function PhotoInput({ value, onChange, name, error }: { value: NewPhoto | null; onChange: (p: NewPhoto | null) => void; name: string; error?: string }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  return (
    <div className="flex items-center gap-4">
      {value ? <img src={value.photo} alt="" className="h-20 w-20 rounded-full object-cover" /> : (
        <span className={`flex h-20 w-20 items-center justify-center rounded-full border-2 border-dashed ${error ? 'border-red-400 text-red-500' : 'border-slate-300 text-slate-400'}`}><Camera className="h-6 w-6" /></span>
      )}
      <Button variant="secondary" size="sm" icon={<ImagePlus className="h-4 w-4" />} onClick={() => setOpen(true)}>{value ? t('photo.change') : t('photo.add')}</Button>
      {open && (
        <PhotoEditor
          title={name ? `${t('photo.title')} — ${name}` : t('photo.title')}
          canRemove={Boolean(value)}
          preview={value ? <img src={value.photo} alt="" className="h-64 w-64 rounded-2xl object-cover" /> : <Avatar name={name || '?'} size="xl" />}
          onSave={onChange}
          onRemove={() => onChange(null)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
