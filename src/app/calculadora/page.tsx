'use client'

import { useMemo, useState } from 'react'
import { AuthGuard } from '@/components/layout/AuthGuard'
import { DashboardLayout } from '@/components/layout/DashboardLayout'
import { splitInvoice, withoutVat } from '@/lib/invoiceSplit'
import { ArrowDown } from 'lucide-react'

const LABEL = 'block mb-1.5 text-[10px] font-medium tracking-[0.16em] uppercase text-ink-40'
const FIELD = 'h-10 px-3 border border-input rounded-md bg-paper text-sm text-ink placeholder-ink-40 focus:outline-none focus:border-accent focus:ring-[3px] focus:ring-black/[0.06] transition-colors'

/** "1.234,5" o "1234.5" → número */
function num(v: string): number {
  const clean = v.trim().replace(/\s/g, '')
  if (!clean) return 0
  // con coma decimal: los puntos son miles
  const n = clean.includes(',') ? Number(clean.replace(/\./g, '').replace(',', '.')) : Number(clean)
  return Number.isFinite(n) ? n : 0
}

const eur = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n)
const pct = (n: number) => `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 }).format(n * 100)} %`

export default function CalculadoraPage() {
  return (
    <AuthGuard>
      <DashboardLayout>
        <Calculadora />
      </DashboardLayout>
    </AuthGuard>
  )
}

function Calculadora() {
  const [base, setBase] = useState('')
  const [vat, setVat] = useState(0.21)
  const [irpf, setIrpf] = useState('21')
  const [withVat, setWithVat] = useState('')

  const r = useMemo(() => splitInvoice({ base: num(base), vat, irpf: num(irpf) / 100 }), [base, vat, irpf])
  const stripped = withoutVat(num(withVat))

  return (
    <div className="px-8 py-12 max-w-5xl">
      <h1 className="text-2xl font-medium tracking-tight text-ink mb-2">Calculadora</h1>
      <p className="text-sm text-ink-60 mb-10 max-w-xl">
        Cuánto nos queda de una factura: se quita el IVA, apartamos el IRPF y el resto se reparte a medias, apartando un 10 % de cada mitad. Mismas fórmulas que la hoja de treseiscero.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] gap-8 items-start">
        {/* Datos */}
        <div className="space-y-6">
          <label className="block">
            <span className={LABEL}>Base imponible</span>
            <div className="relative">
              <input
                autoFocus
                className={`${FIELD} w-full pr-8 text-base`}
                value={base}
                inputMode="decimal"
                placeholder="0,00"
                onChange={(e) => setBase(e.target.value)}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-40">€</span>
            </div>
          </label>

          <div>
            <span className={LABEL}>¿La factura lleva IVA?</span>
            <div className="inline-flex h-10 rounded-md border border-line bg-paper p-0.5 text-sm">
              {[[0.21, 'Sí, 21 %'], [0, 'No, sin IVA']].map(([v, l]) => (
                <button
                  key={String(v)}
                  onClick={() => setVat(v as number)}
                  className={`px-3.5 rounded-[5px] transition-colors ${vat === v ? 'bg-accent text-on-accent font-medium' : 'text-ink-60 hover:text-ink'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className={LABEL}>IRPF que nos retenemos</span>
            <div className="relative w-28">
              <input
                className={`${FIELD} w-full pr-8 text-right`}
                value={irpf}
                inputMode="decimal"
                onChange={(e) => setIrpf(e.target.value)}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-40">%</span>
            </div>
          </label>

          {/* Quitar el IVA a un importe */}
          <div className="rounded-lg border border-line p-4">
            <span className={LABEL}>Solo tengo el importe con IVA</span>
            <div className="relative">
              <input
                className={`${FIELD} w-full pr-8`}
                value={withVat}
                inputMode="decimal"
                placeholder="Venta con IVA"
                onChange={(e) => setWithVat(e.target.value)}
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-40">€</span>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span className="text-ink-60">Sin IVA <span className="text-ink font-medium tabular-nums">{eur(stripped)}</span></span>
              <button
                disabled={!num(withVat)}
                onClick={() => { setBase(String(Math.round(stripped * 100) / 100).replace('.', ',')); setVat(0.21) }}
                className="flex items-center gap-1 h-8 px-2.5 rounded-md border border-line text-xs text-ink-60 hover:text-ink hover:border-input disabled:opacity-40"
              >
                <ArrowDown size={12} strokeWidth={2} className="rotate-[-90deg] lg:rotate-0" />Usar como base
              </button>
            </div>
          </div>
        </div>

        {/* Resultado */}
        <div className="rounded-lg border border-line bg-paper overflow-hidden">
          <Row label="Total de la factura" hint={vat ? `Base más ${pct(vat)} de IVA (${eur(r.vatAmount)})` : 'Sin IVA'} value={r.totalWithVat} />
          <Row label="IRPF a apartar" hint={`${pct(num(irpf) / 100)} de la base`} value={-r.irpfAmount} muted />
          <Row label="Lo que nos llevamos" hint="Base menos IRPF" value={r.keep} strong />
          <Row label="La mitad para cada uno" hint="50 %" value={r.half} />
          <Row label="10 % de cada mitad" hint="Se aparta de cada mitad" value={-r.reserveAmount} muted />
          <div className="flex items-baseline justify-between gap-4 px-5 py-5 bg-surface">
            <span>
              <span className="block text-sm font-medium text-ink">Neto para cada uno</span>
              <span className="block text-xs text-ink-40 mt-0.5">Lo que va a la cuenta de Eric y a la de Andoni</span>
            </span>
            <span className="text-3xl font-medium tracking-tight tabular-nums text-ink">{eur(r.net)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function Row({ label, hint, value, strong, muted }: { label: string; hint: string; value: number; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-3.5 border-b border-line">
      <span>
        <span className={`block text-sm ${strong ? 'font-medium text-ink' : 'text-ink'}`}>{label}</span>
        <span className="block text-xs text-ink-40 mt-0.5">{hint}</span>
      </span>
      <span className={`tabular-nums whitespace-nowrap ${strong ? 'text-lg font-medium text-ink' : muted ? 'text-sm text-ink-60' : 'text-sm text-ink'}`}>
        {eur(value || 0)}
      </span>
    </div>
  )
}
