import { dayOfMonthISO, invoiceDates, isoParts, recurrenceDueISO, resolveInvoiceRef } from '@/lib/dates';
import type { Recurrence, Transaction } from '@/types';
import type { CardNow, FinanceData, InvoicePhase, InvoiceRow, InvoiceView } from './types';

/** Fixos de cartão cuja competência cai nesta fatura e que ainda não viraram lançamento. */
export function projectedCardFixos(
  d: FinanceData, cardId: string, month: number, year: number,
): { recurrence: Recurrence; dueISO: string; amountCents: number }[] {
  const card = d.accounts.find((a) => a.id === cardId);
  if (!card) return [];
  const closing = card.closingDay ?? 1;
  const dueDay = card.dueDay ?? closing;
  const out: { recurrence: Recurrence; dueISO: string; amountCents: number }[] = [];
  for (const offset of [1, 0, -1]) {
    const obl = new Date(year, month + offset, 1);
    const oM = obl.getMonth(); const oY = obl.getFullYear();
    const mStart = dayOfMonthISO(oY, oM, 1);
    const mEnd = dayOfMonthISO(oY, oM + 1, 0);
    for (const r of d.recurrences) {
      if (r.accountId !== cardId || r.kind !== 'expense' || !r.active) continue;
      if (r.startDate > mEnd || (r.endDate && r.endDate < mStart)) continue;
      const dueISO = recurrenceDueISO(oY, oM, r.day);
      const inv = resolveInvoiceRef(dueISO, closing, dueDay);
      if (inv.refMonth !== month + 1 || inv.refYear !== year) continue;
      // já virou lançamento? testa pela âncora da OCORRÊNCIA (oM/oY), não pela
      // competência da fatura — a baixa pode ter caído em outra fatura.
      const already = d.transactions.some((t) => t.recurrenceId === r.id && t.occMonth === oM + 1 && t.occYear === oY);
      if (already) continue;
      out.push({ recurrence: r, dueISO, amountCents: r.amountCents });
    }
  }
  return out;
}

/** Datas da fatura: as gravadas (o banco corrige) ou, sem fatura ainda, as do cadastro do cartão. */
function datesOf(d: FinanceData, cardId: string, refMonth: number, refYear: number): { closingDate: string; dueDate: string } {
  const inv = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === refYear);
  if (inv) return inv;
  const card = d.accounts.find((a) => a.id === cardId);
  const closing = card?.closingDay ?? 1;
  return invoiceDates(refMonth, refYear, closing, card?.dueDay ?? closing);
}

export function computeInvoiceView(d: FinanceData, cardId: string, month: number, year: number): InvoiceView {
  const refMonth = month + 1;
  const invoice = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === year) ?? null;
  // estorno/crédito que veio do banco abate a fatura (entra com valor negativo).
  // Receita manual no cartão (ex.: "Ajuste de fatura") segue fora, como sempre.
  const posted = invoice
    ? d.transactions
      .filter((t) => t.cardInvoiceId === invoice.id && (t.kind === 'expense' || isImportedCardCredit(t)))
      .map((t) => (t.kind === 'expense' ? t : { ...t, amountCents: -t.amountCents }))
    : [];
  const postedCents = posted.reduce((s, t) => s + t.amountCents, 0);
  const { closingDate, dueDate } = datesOf(d, cardId, refMonth, year);
  const [prevMonth, prevYear] = month === 0 ? [12, year - 1] : [refMonth - 1, year];
  const prev = d.invoices.find((i) => i.accountId === cardId && i.refMonth === prevMonth && i.refYear === prevYear);
  // o banco pode fechar antes da data prevista: aí a seguinte já está recebendo compras
  const prevStillOpen = (!prev || prev.status === 'open') && d.today <= datesOf(d, cardId, prevMonth, prevYear).closingDate;
  const totalCents = invoice?.bankTotalCents ?? postedCents;
  const paidCents = invoice?.status === 'paid' ? totalCents : invoice?.bankPaidCents ?? 0;
  const dueCents = Math.max(0, totalCents - paidCents);
  const phase: InvoicePhase = invoice?.status === 'paid' ? 'paid'
    : d.today > dueDate ? 'late'
      : invoice?.status === 'closed' || d.today > closingDate ? 'closed'
        : prevStillOpen ? 'upcoming' : 'open';
  // fatura fechada não recebe mais nada: o fixo que não veio segue pendente só em Gastos fixos
  const projected = phase === 'open' || phase === 'upcoming' ? projectedCardFixos(d, cardId, month, year) : [];
  const rows: InvoiceRow[] = [
    ...posted.map((t) => ({
      key: t.id, description: t.description || '—', dateISO: t.date, amountCents: t.amountCents,
      type: (t.recurrenceId ? 'fixo' : 'variavel') as InvoiceRow['type'], projected: false,
      installmentNo: t.installmentNo, installmentOf: t.installmentOf,
    })),
    ...projected.map((p) => ({
      key: `proj:${p.recurrence.id}`, description: p.recurrence.description, dateISO: p.dueISO,
      amountCents: p.amountCents, type: 'previsto' as const, projected: true,
    })),
  ].sort((a, b) => (a.dateISO < b.dateISO ? -1 : 1));
  return {
    invoice,
    status: phase === 'paid' ? 'paid' : phase === 'open' || phase === 'upcoming' ? 'open' : 'closed',
    refMonth,
    refYear: year,
    closingISO: closingDate,
    dueISO: dueDate,
    phase,
    totalCents,
    paidCents,
    dueCents,
    postedCents,
    projectedCents: postedCents + projected.reduce((s, p) => s + p.amountCents, 0),
    rows,
  };
}

/** O que mostrar de um cartão hoje, sem depender do mês escolhido na tela. */
export function cardNow(d: FinanceData, cardId: string): CardNow {
  const { y, m } = isoParts(d.today);
  const views = [-2, -1, 0, 1, 2].map((o) => {
    const dt = new Date(y, m + o, 1);
    return computeInvoiceView(d, cardId, dt.getMonth(), dt.getFullYear());
  });
  const open = views.find((v) => v.phase === 'open') ?? views[views.length - 1];
  const toPay = views.find((v) => (v.phase === 'closed' || v.phase === 'late') && v.dueCents > 0) ?? null;
  return { toPay, open, main: toPay ?? open };
}

/** Estorno/crédito no cartão vindo do banco (Open Finance) — abate o total da fatura. */
export const isImportedCardCredit = (t: Pick<Transaction, 'kind' | 'source'>): boolean =>
  t.kind === 'income' && t.source === 'import';
