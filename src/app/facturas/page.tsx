'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthGuard } from '@/components/layout/AuthGuard'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { Download, Eye, Search } from 'lucide-react'

interface Invoice {
  id: string
  number: string | null
  draft: boolean
  client: string
  date: string
  base: number
  tax: number
  total: number
  pending: number
  description: string
  lines: Array<{ name: string; description: string; units: number; price: number }>
}

const LABEL = 'text-[10px] font-medium tracking-[0.16em] uppercase text-ink-40'
const eur = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n || 0)
const day = (iso: string) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

async function authed(path: string) {
  const { auth } = await import('@/lib/firebase')
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error('Sin sesión')
  return fetch(path, { headers: { Authorization: `Bearer ${token}` } })
}

/** "Factura F260061 Equity savvia.pdf" (borrador: "Borrador Equity savvia 2026-12-02.pdf") */
function fileName(inv: Invoice): string {
  // "Equity (Equity)" → "Equity": Holded repite el nombre entre paréntesis
  const client = inv.client.replace(/\s*\(([^)]*)\)\s*$/, (m, inner) => (inv.client.startsWith(inner) ? '' : m)).trim()
  const base = inv.number ? `Factura ${inv.number} ${client} savvia` : `Borrador ${client} savvia ${inv.date}`
  return `${base.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim()}.pdf`
}

export default function FacturasPage() {
  return (
    <AuthGuard>
      <DashboardLayout>
        <Facturas />
      </DashboardLayout>
    </AuthGuard>
  )
}

function Facturas() {
  const [list, setList] = useState<Invoice[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'borradores' | 'emitidas'>('borradores')
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await authed('/api/facturas')
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`)
      setList(data.invoices)
      if (!data.invoices.some((i: Invoice) => i.draft)) setTab('emitidas')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error')
      setList([])
    }
  }, [])
  useEffect(() => { load() }, [load])

  const drafts = useMemo(() => (list || []).filter((i) => i.draft), [list])
  const issued = useMemo(() => (list || []).filter((i) => !i.draft), [list])
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase()
    return (tab === 'borradores' ? drafts : issued).filter((i) => !n || i.client.toLowerCase().includes(n) || (i.number || '').toLowerCase().includes(n))
  }, [tab, drafts, issued, q])

  async function pdf(inv: Invoice, mode: 'ver' | 'descargar') {
    // la ventana se abre antes del await para que el navegador no la bloquee
    const win = mode === 'ver' ? window.open('about:blank', '_blank') : null
    setBusy(inv.id + mode)
    try {
      const res = await authed(`/api/facturas/${inv.id}/pdf`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'No se ha podido descargar')
      const url = URL.createObjectURL(await res.blob())
      if (win) win.location.href = url
      else {
        const a = document.createElement('a')
        a.href = url
        a.download = fileName(inv)
        a.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (e) {
      win?.close()
      setError(e instanceof Error ? e.message : 'Error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="px-8 py-12 max-w-5xl">
      <h1 className="text-2xl font-medium tracking-tight text-ink mb-2">Facturas</h1>
      <p className="text-sm text-ink-60 mb-8 max-w-xl">
        Los borradores de Holded y las facturas emitidas desde el 2 de diciembre de 2026. Los borradores los prepara Claude desde el conector y se aprueban desde Claude o en Holded; aquí se revisan y se descargan.
      </p>

      {list !== null && list.length > 0 && (
        <div className="grid grid-cols-2 gap-px rounded-lg border border-line bg-line overflow-hidden mb-6">
          <Stat label="Borradores" value={String(drafts.length)} sub={drafts.length ? eur(drafts.reduce((s, i) => s + i.total, 0)) : ''} />
          <Stat label="Emitidas" value={String(issued.length)} sub={issued.length ? eur(issued.reduce((s, i) => s + i.base, 0)) + ' de base' : ''} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <div className="inline-flex h-8 rounded-md border border-line bg-paper p-0.5 text-xs">
          {([['borradores', `Borradores ${drafts.length}`], ['emitidas', `Emitidas ${issued.length}`]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-2.5 rounded-[5px] transition-colors ${tab === k ? 'bg-surface text-ink font-medium' : 'text-ink-60 hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search size={13} strokeWidth={1.75} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-40" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente o número" className="h-8 w-56 pl-8 pr-3 rounded-md border border-line bg-paper text-[13px] text-ink placeholder-ink-40 focus:outline-none focus:border-input" />
        </div>
      </div>

      {error && <p className="mb-3 text-xs text-[#B91C1C]">{error}</p>}

      {list === null ? (
        <div className="py-16 flex justify-center"><div className="w-5 h-5 border border-ink border-t-transparent rounded-full animate-spin" /></div>
      ) : !shown.length ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-6 text-sm text-ink-40">
          {tab === 'borradores' ? 'No hay borradores. Pídele a Claude una factura suelta o las de fin de mes.' : q ? 'Ninguna factura coincide.' : 'Aún no hay facturas emitidas desde aquí.'}
        </p>
      ) : (
        <ul className="rounded-lg border border-line divide-y divide-line overflow-hidden">
          {shown.map((inv) => (
            <li key={inv.id} className="px-4 py-3.5 hover:bg-surface/60 transition-colors">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="w-24 shrink-0">
                  {inv.draft
                    ? <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium" style={{ color: '#B45309', background: '#B4530914', boxShadow: 'inset 0 0 0 1px #B4530929' }}>Borrador</span>
                    : <span className="text-sm font-medium text-ink tabular-nums">{inv.number}</span>}
                </span>
                <span className="flex-1 min-w-[10rem]">
                  <span className="block text-sm text-ink truncate">{inv.client}</span>
                  <span className="block text-xs text-ink-40 truncate">{inv.description || inv.lines[0]?.name}</span>
                </span>
                <span className="w-24 text-xs text-ink-60">{day(inv.date)}</span>
                <span className="w-28 text-right">
                  <span className="block text-sm font-medium text-ink tabular-nums">{eur(inv.total)}</span>
                  <span className="block text-[11px] text-ink-40 tabular-nums">{eur(inv.base)} base</span>
                </span>
                <span className="flex items-center gap-1 shrink-0">
                  <button onClick={() => pdf(inv, 'ver')} disabled={!!busy} title="Ver PDF" aria-label="Ver PDF" className="p-1.5 rounded-md text-ink-40 hover:text-ink hover:bg-surface-hover disabled:opacity-40">
                    {busy === inv.id + 'ver' ? <span className="block w-3.5 h-3.5 border border-ink border-t-transparent rounded-full animate-spin" /> : <Eye size={14} strokeWidth={1.75} />}
                  </button>
                  <button onClick={() => pdf(inv, 'descargar')} disabled={!!busy} title="Descargar PDF" aria-label="Descargar PDF" className="p-1.5 rounded-md text-ink-40 hover:text-ink hover:bg-surface-hover disabled:opacity-40">
                    {busy === inv.id + 'descargar' ? <span className="block w-3.5 h-3.5 border border-ink border-t-transparent rounded-full animate-spin" /> : <Download size={14} strokeWidth={1.75} />}
                  </button>
                </span>
              </div>
              {inv.draft && inv.lines.length > 0 && (
                <ul className="mt-2 ml-28 space-y-0.5 text-xs text-ink-60">
                  {inv.lines.map((l, i) => (
                    <li key={i}>
                      {l.name}{l.description ? <span className="text-ink-40">{`, ${l.description}`}</span> : null}
                      <span className="text-ink-40">{`: ${l.units !== 1 ? `${l.units} × ` : ''}${eur(l.price)}`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-40">Para aprobar un borrador, díselo a Claude («aprueba el borrador de Equity») o hazlo en Holded.</p>
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-paper px-4 py-3.5">
      <span className={`${LABEL} block mb-1.5`}>{label}</span>
      <span className="block text-xl font-medium tracking-tight text-ink tabular-nums">{value}</span>
      {sub && <span className="block text-xs text-ink-40 mt-0.5 tabular-nums">{sub}</span>}
    </div>
  )
}
