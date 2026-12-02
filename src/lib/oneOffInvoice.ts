/**
 * Factura suelta (no de bolsa de horas): un cliente pide "cóbrame este trabajo".
 * Se calca la ÚLTIMA factura de ese contacto en Holded (impuestos, retención, cuenta,
 * forma de pago, diseño, idioma) y solo cambian las líneas y la fecha. Siempre BORRADOR.
 */
import { listAll, getInvoice, createInvoiceDraft, getContactInfo, type V2Doc } from './holded'

export interface OneOffLine { concepto: string; detalle?: string; importe: number; unidades?: number }

const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '0').replace(/\./g, '').replace(',', '.')) || 0)
const eur = (n: number) => new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(n)

function madridToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export interface OneOffProposal {
  ok: boolean
  text: string            // lo que se le enseña a Eric
  body?: Record<string, unknown>
}

/** Busca el contacto por sus facturas de los últimos 2 años; si hay varios, pide elegir */
async function templateFor(cliente: string): Promise<{ tpl?: V2Doc; error?: string }> {
  const now = new Date()
  const docs = await listAll('invoices', {
    start_date: new Date(now.getTime() - 2 * 365 * 86400000).toISOString(),
    end_date: now.toISOString(), approval_status: 'approved', sort: '-date',
  }, true)
  const n = cliente.toLowerCase().trim()
  const hits = docs.filter((d) => !d.draft && (d.contact_name || '').toLowerCase().includes(n))
  if (!hits.length) return { error: `No hay facturas de "${cliente}" en Holded en los últimos 2 años. La primera vez hay que hacerla a mano en Holded (o dime el nombre exacto del contacto).` }
  const contacts = new Map<string, { name: string; last: string }>()
  for (const d of hits) {
    const id = String(d.contact_id)
    const cur = contacts.get(id)
    if (!cur || String(d.date) > cur.last) contacts.set(id, { name: d.contact_name || '', last: String(d.date).slice(0, 10) })
  }
  if (contacts.size > 1) {
    // si uno coincide exacto, ese
    const exact = [...contacts.entries()].find(([, c]) => c.name.toLowerCase() === n)
    if (!exact) {
      return { error: `"${cliente}" coincide con varios contactos de Holded. Repite con el nombre exacto:\n${[...contacts.values()].map((c) => `- ${c.name} (última factura ${c.last})`).join('\n')}` }
    }
    hits.splice(0, hits.length, ...hits.filter((d) => String(d.contact_id) === exact[0]))
  }
  hits.sort((a, b) => String(b.date).localeCompare(String(a.date)))
  return { tpl: await getInvoice(String(hits[0].id)) }
}

export async function proposeOneOff(cliente: string, lineas: OneOffLine[], opts: { fecha?: string; iva?: number } = {}): Promise<OneOffProposal> {
  if (!lineas.length) return { ok: false, text: 'Faltan las líneas (concepto e importe).' }
  for (const l of lineas) {
    if (!l.concepto?.trim()) return { ok: false, text: 'Cada línea necesita concepto.' }
    if (!(num(l.importe) > 0)) return { ok: false, text: `Importe inválido en "${l.concepto}": ${l.importe}` }
  }
  const fecha = opts.fecha || madridToday()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, text: `Fecha inválida (YYYY-MM-DD): ${fecha}` }

  const { tpl, error } = await templateFor(cliente)
  if (!tpl) return { ok: false, text: error || 'Sin plantilla' }
  const tplLine = ((tpl.lines as Array<Record<string, unknown>>) || [])[0] || {}
  const taxes = opts.iva === undefined
    ? (Array.isArray(tplLine.taxes) ? tplLine.taxes : [])
    : opts.iva === 0 ? ['s_iva_0'] : [`s_iva_${opts.iva}`]
  const ivaPct = (() => { const m = (taxes as string[]).map((t) => String(t).match(/iva_(\d+)/)).find(Boolean); return m ? Number(m[1]) : 0 })()
  const retention = num(tplLine.retention)

  const items = lineas.map((l) => ({
    name: l.concepto.trim(),
    description: (l.detalle || '').trim(),
    units: l.unidades && l.unidades > 0 ? l.unidades : 1,
    price: r2(num(l.importe)),
    discount: 0,
    taxes,
    retention,
    ...(tplLine.account ? { account: tplLine.account } : {}),
  }))
  const base = r2(items.reduce((s, i) => s + i.units * i.price, 0))
  const ivaAmount = r2(base * ivaPct / 100)
  const retAmount = r2(base * retention / 100)
  const total = r2(base + ivaAmount - retAmount)

  const body: Record<string, unknown> = {
    contact_id: tpl.contact_id,
    description: items[0].name,
    date: fecha,
    language: tpl.language || 'es',
    currency: 'EUR',
    items,
    ...(tpl.payment_method_id ? { payment_method_id: tpl.payment_method_id } : {}),
    ...(tpl.design_id ? { design_id: tpl.design_id } : {}),
  }

  // ¿Hay ya un borrador de este contacto con el mismo importe en los últimos 30 días? (evita duplicados)
  const recent = await listAll('invoices', {
    contact_id: String(tpl.contact_id),
    start_date: new Date(Date.now() - 30 * 86400000).toISOString(),
    end_date: new Date(Date.now() + 86400000).toISOString(),
  }, true)
  const dupe = recent.find((d) => d.draft && Math.abs(num(d.subtotal ?? d.total) - base) < 0.01)

  const ficha = await getContactInfo(String(tpl.contact_id))
  const fichaTxt = ficha ? [ficha.name, ficha.code && `CIF ${ficha.code}`, ficha.city, ficha.email].filter(Boolean).join(', ') : 'no se pudo leer la ficha del contacto'
  const text = [
    `Factura suelta para ${tpl.contact_name} (calcada de ${tpl.document_number || 'su última factura'}, ${String(tpl.date).slice(0, 10)})`,
    `  Contacto en Holded: ${fichaTxt}. Comprueba que es el cliente correcto.`,
    ...items.map((i) => `  ${i.name}${i.description ? ` (${i.description})` : ''}: ${i.units > 1 ? `${i.units} × ${eur(i.price)} = ` : ''}${eur(i.units * i.price)}`),
    `  Base ${eur(base)}, IVA ${ivaPct} % ${eur(ivaAmount)}${retention ? `, retención ${retention} % −${eur(retAmount)}` : ''}, total ${eur(total)}`,
    `  Fecha ${fecha}, idioma ${body.language}`,
    dupe ? `  ⚠ Ya hay un BORRADOR de ${eur(base)} para este contacto en los últimos 30 días: no se creará otro.` : '',
  ].filter(Boolean).join('\n')

  return { ok: !dupe, text, body }
}

export async function createOneOff(cliente: string, lineas: OneOffLine[], opts: { fecha?: string; iva?: number } = {}): Promise<{ text: string; isError?: boolean }> {
  const p = await proposeOneOff(cliente, lineas, opts)
  if (!p.ok || !p.body) return { text: `No creado.\n${p.text}`, isError: true }
  const created = await createInvoiceDraft(p.body)
  return { text: `✓ Borrador creado en Holded (sin número, sin enviar: apruébalo tú en Holded)\n${p.text}\nId: ${created.id}` }
}
