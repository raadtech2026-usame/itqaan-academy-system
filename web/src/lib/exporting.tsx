import { FileDown, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../components/ui'
import { useAuth } from './auth'
import { downloadExcel, type SheetSpec } from './excel'
import { useT } from './i18n'
import { openPreviewTab, PdfReport } from './pdf'
import { useToast } from './toast'

/**
 * PDF: the preview tab is opened synchronously inside the click (so pop-up blockers
 * allow it); the report is then built and shown there with a Download button.
 */
export function usePdfPreview() {
  const { t } = useT()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const labels = { title: t('preview.title'), download: t('preview.download'), hint: t('preview.hint') }
  /** `build` returns the report, or [report, filename] when the name depends on the data. */
  const run = (filename: string | null, build: () => Promise<PdfReport | [PdfReport, string]>) => {
    const win = openPreviewTab(t('reports.generating'))
    setBusy(true)
    build()
      .then((out) => {
        const [r, name] = Array.isArray(out) ? out : [out, filename ?? 'report.pdf']
        r.preview(win, name, labels)
      })
      .catch((e) => {
        win?.close()
        toast((e as Error).message || t('common.error'), 'error')
      })
      .finally(() => setBusy(false))
  }
  return { busy, run }
}

export function useExcelExport() {
  const { t } = useT()
  const { app } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async (filename: string, reportTitle: string, subtitle: string, sheets: SheetSpec[]) => {
    setBusy(true)
    try {
      await downloadExcel(filename, sheets, { app, reportTitle, subtitle, photoLabel: t('photo.column') })
    } catch (e) {
      toast((e as Error).message || t('common.error'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

export function ExportButtons({ onPdf, onExcel, pdfBusy, excelBusy, disabled }: {
  onPdf?: () => void
  onExcel?: () => void
  pdfBusy?: boolean
  excelBusy?: boolean
  disabled?: boolean
}) {
  const { t } = useT()
  return (
    <>
      {onExcel && (
        <Button variant="secondary" icon={<FileSpreadsheet className="h-4 w-4 text-sage-700" />} loading={excelBusy} disabled={disabled} onClick={onExcel}>
          {t('reports.excel')}
        </Button>
      )}
      {onPdf && (
        <Button icon={<FileDown className="h-4 w-4" />} loading={pdfBusy} disabled={disabled} onClick={onPdf}>
          {t('reports.preview')}
        </Button>
      )}
    </>
  )
}
