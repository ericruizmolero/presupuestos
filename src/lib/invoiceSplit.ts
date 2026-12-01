/**
 * Reparto de una factura entre Eric y Andoni, con las mismas fórmulas que la hoja
 * "treseiscero | 2026" (pestaña Cálculo IRPFIVA). No cambiar sin cambiar la hoja.
 *
 *   Previo con IVA   = base * IVA + base             (D8)
 *   Precio de IRPF   = IRPF * base                    (D10)
 *   Lo que me llevo  = base - IRPF                    (H6)
 *   Mitad            = lo que me llevo / 2            (H7)
 *   10 %             = mitad * 0,1                    (H8)
 *   Neto por persona = mitad - 10 %                   (H9)
 *   Venta sin IVA    = venta con IVA / 1,21           (D16)
 */
export interface SplitInput {
  base: number      // base imponible
  vat: number       // IVA en tanto por uno (0 o 0,21)
  irpf: number      // IRPF a retenernos, en tanto por uno (0,21)
  share?: number    // parte de cada uno (0,5)
  reserve?: number  // lo que se aparta de cada mitad (0,1)
}

export function splitInvoice({ base, vat, irpf, share = 0.5, reserve = 0.1 }: SplitInput) {
  const totalWithVat = base * vat + base
  const vatAmount = totalWithVat - base
  const irpfAmount = irpf * base
  const keep = base - irpfAmount
  const half = keep * share
  const reserveAmount = half * reserve
  const net = half - reserveAmount
  return { totalWithVat, vatAmount, irpfAmount, keep, half, reserveAmount, net }
}

/** Venta con IVA → sin IVA (IVA del 21 %), como D16 */
export function withoutVat(totalWithVat: number) {
  return totalWithVat / 1.21
}
