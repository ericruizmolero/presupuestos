/** Facturas de Holded para la sección Facturas: borradores y las emitidas desde ISSUED_FROM. Solo Eric y Andoni */
import { NextRequest, NextResponse } from 'next/server'
import { verifyStudioUser } from '@/lib/serverAuth'
import { holdedConfigured, recentInvoiceList, getInvoice } from '@/lib/holded'

export const runtime = 'nodejs'
export const maxDuration = 60

const n = (v: unknown) => Number(String(v ?? 0).replace(',', '.')) || 0
/** Las emitidas, solo desde que existe esta sección: las anteriores ya están gestionadas */
const ISSUED_FROM = '2026-12-02'

export async function GET(req: NextRequest) {
  if (!(await verifyStudioUser(req))) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  if (!holdedConfigured()) return NextResponse.json({ error: 'Holded no está conectado' }, { status: 503 })
  try {
    const docs = (await recentInvoiceList(3)).filter((d) => d.draft || String(d.date || '').slice(0, 10) >= ISSUED_FROM)
    // Los borradores con sus líneas (son pocos); las emitidas, solo cabecera
    const drafts = await Promise.all(docs.filter((d) => d.draft).map((d) => getInvoice(String(d.id)).catch(() => d)))
    const byId = new Map(drafts.map((d) => [String(d.id), d]))
    const invoices = docs.map((d0) => {
      const d = byId.get(String(d0.id)) || d0
      return {
        id: String(d.id),
        number: d.draft ? null : (d.document_number as string) || null,
        draft: !!d.draft,
        client: d.contact_name || '',
        date: String(d.date || '').slice(0, 10),
        base: n(d.subtotal),
        tax: n(d.tax),
        total: n(d.total),
        pending: n(d.payments_pending),
        description: (d.description as string) || '',
        lines: ((d.lines as Array<Record<string, unknown>>) || []).map((l) => ({ name: String(l.name || ''), description: String(l.description || ''), units: n(l.units), price: n(l.price) })),
      }
    })
    return NextResponse.json({ invoices })
  } catch (e) {
    console.error('[facturas]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'No se han podido leer las facturas de Holded' }, { status: 502 })
  }
}
