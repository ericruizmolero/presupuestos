/** PDF de una factura de Holded. Solo Eric y Andoni */
import { NextRequest, NextResponse } from 'next/server'
import { verifyStudioUser } from '@/lib/serverAuth'
import { invoicePdf } from '@/lib/holded'

export const runtime = 'nodejs'
export const maxDuration = 60

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await verifyStudioUser(req))) return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  const { id } = await params
  if (!/^[a-f0-9]{24}$/i.test(id)) return NextResponse.json({ error: 'Id inválido' }, { status: 400 })
  try {
    const pdf = await invoicePdf(id)
    return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store' } })
  } catch (e) {
    console.error('[facturas/pdf]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'No se ha podido descargar el PDF' }, { status: 502 })
  }
}
