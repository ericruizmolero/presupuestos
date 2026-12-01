'use client'

import { useEffect, useRef, useState } from 'react'
import { Delete } from 'lucide-react'

type Op = '+' | '-' | '×' | '÷'

/** Quita el ruido de coma flotante (0,1 + 0,2) */
const clean = (n: number) => (Number.isFinite(n) ? Number(n.toPrecision(12)) : NaN)

function apply(a: number, b: number, op: Op): number {
  if (op === '+') return clean(a + b)
  if (op === '-') return clean(a - b)
  if (op === '×') return clean(a * b)
  return b === 0 ? NaN : clean(a / b)
}

/** Evalúa n op n op n… con prioridad: primero × y ÷, luego + y − */
function evaluate(t: Array<number | Op>): number {
  const sums: number[] = []
  const signs: Op[] = []
  let cur = t[0] as number
  for (let i = 1; i < t.length; i += 2) {
    const op = t[i] as Op
    const n = t[i + 1] as number
    if (op === '×' || op === '÷') cur = apply(cur, n, op)
    else { sums.push(cur); signs.push(op); cur = n }
  }
  sums.push(cur)
  let r = sums[0]
  for (let i = 0; i < signs.length; i++) r = apply(r, sums[i + 1], signs[i])
  return r
}

/** La cadena final de × y ÷ (lo que ya se puede calcular si sigue otro × o ÷) */
function trailingProducts(t: Array<number | Op>): Array<number | Op> {
  let i = t.length - 1
  while (i >= 2 && (t[i - 1] === '×' || t[i - 1] === '÷')) i -= 2
  return t.slice(i)
}

/** "1234.5" → "1.234,5" (deja la coma final mientras se escribe) */
function show(entry: string): string {
  if (entry === 'NaN') return 'Error'
  const neg = entry.startsWith('-')
  const [int, dec] = (neg ? entry.slice(1) : entry).split('.')
  const grouped = Number(int || '0').toLocaleString('es-ES', { maximumFractionDigits: 0, useGrouping: true })
  return `${neg ? '-' : ''}${grouped}${dec !== undefined ? `,${dec}` : ''}`
}

const toEntry = (n: number) => (Number.isNaN(n) ? 'NaN' : String(n))

/**
 * Calculadora de bolsillo, como la del iPhone: opera de izquierda a derecha,
 * = repite la última operación, % divide entre 100. También funciona con el teclado.
 */
export function PocketCalculator({ onUse }: { onUse?: (value: number) => void }) {
  const [entry, setEntry] = useState('0')     // lo que se ve
  const [tokens, setTokens] = useState<Array<number | Op>>([]) // n, op, n, op… pendientes
  const [fresh, setFresh] = useState(true)    // el siguiente dígito empieza número nuevo
  const [last, setLast] = useState<{ op: Op; b: number } | null>(null)
  const [trail, setTrail] = useState('')      // operación en curso, en pequeño
  const box = useRef<HTMLDivElement>(null)

  const value = entry === 'NaN' ? NaN : Number(entry)
  const pendingOp = tokens.length ? (tokens[tokens.length - 1] as Op) : null

  function digit(d: string) {
    if (entry === 'NaN' || fresh) { setEntry(d === '.' ? '0.' : d); setFresh(false); return }
    if (d === '.' && entry.includes('.')) return
    if (entry.replace(/[-.]/g, '').length >= 12) return
    setEntry(entry === '0' && d !== '.' ? d : entry + d)
  }

  const trailOf = (t: Array<number | Op>) => t.map((x) => (typeof x === 'number' ? show(toEntry(x)) : x)).join(' ')

  function operator(next: Op) {
    if (entry === 'NaN') return
    // cambiar de operador sin haber escrito número: se sustituye
    if (fresh && pendingOp) {
      const t = [...tokens.slice(0, -1), next]
      setTokens(t); setTrail(trailOf(t)); return
    }
    const t = [...tokens, value]
    // como el iPhone: × y ÷ antes que + y −; se enseña el resultado parcial que ya se puede calcular
    const partial = next === '+' || next === '-' ? evaluate(t) : evaluate(trailingProducts(t))
    setEntry(toEntry(partial))
    const withOp = [...t, next]
    setTokens(withOp); setTrail(trailOf(withOp)); setFresh(true); setLast(null)
  }

  function equals() {
    if (entry === 'NaN') return
    if (tokens.length) {
      const b = value
      const t = [...tokens, b]
      const r = evaluate(t)
      setTrail(`${trailOf(t)} =`)
      setEntry(toEntry(r)); setLast({ op: pendingOp as Op, b }); setTokens([]); setFresh(true)
    } else if (last) {
      const r = apply(value, last.b, last.op)
      setTrail(`${show(entry)} ${last.op} ${show(toEntry(last.b))} =`)
      setEntry(toEntry(r)); setFresh(true)
    }
  }

  function clear() {
    if (entry !== '0' && !fresh) { setEntry('0'); setFresh(true); return } // C: solo el número
    setEntry('0'); setTokens([]); setFresh(true); setLast(null); setTrail('')  // AC
  }

  function backspace() {
    if (fresh || entry === 'NaN') return
    const next = entry.slice(0, -1)
    setEntry(!next || next === '-' ? '0' : next)
  }

  const negate = () => entry !== 'NaN' && setEntry(entry.startsWith('-') ? entry.slice(1) : entry === '0' ? '0' : '-' + entry)
  const percent = () => { if (entry !== 'NaN') { setEntry(toEntry(clean(value / 100))); setFresh(true) } }

  // Teclado: solo cuando la calculadora tiene el foco
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onKey = (e: KeyboardEvent) => {
      const k = e.key
      if (/^[0-9]$/.test(k)) digit(k)
      else if (k === ',' || k === '.') digit('.')
      else if (k === '+') operator('+')
      else if (k === '-') operator('-')
      else if (k === '*' || k === 'x') operator('×')
      else if (k === '/') operator('÷')
      else if (k === 'Enter' || k === '=') equals()
      else if (k === 'Backspace') backspace()
      else if (k === 'Escape') clear()
      else if (k === '%') percent()
      else return
      e.preventDefault()
    }
    el.addEventListener('keydown', onKey)
    return () => el.removeEventListener('keydown', onKey)
  })

  const isAC = entry === '0' || fresh
  const KEY = 'h-12 rounded-md text-lg tabular-nums transition-colors active:scale-[0.97] select-none'
  const num = `${KEY} bg-paper border border-line text-ink hover:bg-surface`
  const fn = `${KEY} bg-surface border border-line text-ink-60 hover:text-ink text-base`
  const opk = (o: Op) => `${KEY} ${pendingOp === o && fresh ? 'bg-paper text-ink border border-accent' : 'bg-accent text-on-accent hover:bg-accent-hover'}`

  return (
    <div
      ref={box}
      tabIndex={0}
      className="rounded-lg border border-line bg-paper p-4 outline-none focus-visible:border-accent"
      aria-label="Calculadora"
    >
      <div className="px-2 pb-3 text-right">
        <div className="h-4 text-xs text-ink-40 tabular-nums truncate">{trail}</div>
        <div className="flex items-center justify-end gap-2">
          <span className="text-4xl font-medium tracking-tight text-ink tabular-nums truncate" title={entry}>{show(entry)}</span>
          {!fresh && entry !== '0' && (
            <button onClick={backspace} aria-label="Borrar" className="p-1 rounded text-ink-40 hover:text-ink"><Delete size={16} strokeWidth={1.75} /></button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <button className={fn} onClick={clear}>{isAC ? 'AC' : 'C'}</button>
        <button className={fn} onClick={negate}>+/−</button>
        <button className={fn} onClick={percent}>%</button>
        <button className={opk('÷')} onClick={() => operator('÷')}>÷</button>
        {['7', '8', '9'].map((d) => <button key={d} className={num} onClick={() => digit(d)}>{d}</button>)}
        <button className={opk('×')} onClick={() => operator('×')}>×</button>
        {['4', '5', '6'].map((d) => <button key={d} className={num} onClick={() => digit(d)}>{d}</button>)}
        <button className={opk('-')} onClick={() => operator('-')}>−</button>
        {['1', '2', '3'].map((d) => <button key={d} className={num} onClick={() => digit(d)}>{d}</button>)}
        <button className={opk('+')} onClick={() => operator('+')}>+</button>
        <button className={`${num} col-span-2 text-left pl-5`} onClick={() => digit('0')}>0</button>
        <button className={num} onClick={() => digit('.')}>,</button>
        <button className={`${KEY} bg-accent text-on-accent hover:bg-accent-hover`} onClick={equals}>=</button>
      </div>
      {onUse && (
        <button
          disabled={entry === 'NaN'}
          onClick={() => onUse(clean(value))}
          className="mt-3 w-full h-9 rounded-md border border-line text-xs text-ink-60 hover:text-ink hover:border-input disabled:opacity-40"
        >
          Usar como base imponible
        </button>
      )}
    </div>
  )
}
