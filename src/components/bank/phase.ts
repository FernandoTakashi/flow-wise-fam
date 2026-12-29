// Como a situação da fatura vira texto — um lugar só, pra não divergir entre telas.
import type { InvoicePhase, InvoiceView } from '@/core';
import { formatDayMonthShort } from '@/lib/dates';

export const PHASE_LABEL: Record<InvoicePhase, string> = {
  upcoming: 'prevista', open: 'aberta', closed: 'fechada', late: 'vencida', paid: 'paga',
};

/** Curto, pra caber no topo do cartão. */
export function phaseShort(v: InvoiceView): string {
  if (v.phase === 'open') return v.totalCents === 0 ? 'sem compras' : `aberta até ${formatDayMonthShort(v.closingISO)}`;
  if (v.phase === 'closed') return `vence ${formatDayMonthShort(v.dueISO)}`;
  if (v.phase === 'late') return `venceu ${formatDayMonthShort(v.dueISO)}`;
  return PHASE_LABEL[v.phase];
}

export function phaseLong(v: InvoiceView): string {
  const due = formatDayMonthShort(v.dueISO);
  if (v.phase === 'open') return `Fecha em ${formatDayMonthShort(v.closingISO)} e vence em ${due}`;
  if (v.phase === 'closed') return `Fechou em ${formatDayMonthShort(v.closingISO)} e vence em ${due}`;
  if (v.phase === 'late') return `Venceu em ${due}`;
  if (v.phase === 'paid') return `Vencimento em ${due}`;
  return `Vence em ${due}. São as parcelas e os fixos já conhecidos`;
}

/** O valor que interessa em cada situação. */
export const invoiceAmount = (v: InvoiceView): number =>
  (v.phase === 'paid' ? v.totalCents : v.phase === 'upcoming' ? v.projectedCents : v.dueCents);
