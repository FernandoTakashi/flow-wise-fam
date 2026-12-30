import { dayOfMonthISO, invoiceDates, isoParts, recurrenceDueISO, resolveInvoiceRef } from '@/lib/dates';
import type { Recurrence, Transaction } from '@/types';
import type { FinanceData, InvoicePhase, InvoiceRow, InvoiceView } from './types';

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

const installmentBase = (description: string): string => description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '').trim().toUpperCase();
/** sem parcela nova há mais faturas que isso, a compra foi quitada ou cancelada */
const INSTALLMENT_STALE_MONTHS = 2;

/**
 * Parcelas que com certeza caem nesta fatura e o banco ainda não listou. O Itaú manda de
 * uma vez as parcelas futuras das compras novas, mas as das antigas só quando a fatura fecha.
 */
export function projectedInstallments(
  d: FinanceData, cardId: string, month: number, year: number,
): { last: Transaction; installmentNo: number; dateISO: string }[] {
  const target = year * 12 + month;
  const { y, m } = isoParts(d.today);
  const indexOf = (t: Transaction) => t.refYear * 12 + t.refMonth - 1;
  const parcels = d.transactions.filter((t) => t.accountId === cardId && t.source === 'import' && t.kind === 'expense'
    && t.installmentNo != null && (t.installmentOf ?? 0) > 1);
  // cada parcela da mesma compra cai uma fatura depois da outra: isso identifica a compra
  const purchase = (t: Transaction) => `${installmentBase(t.description)}|${t.installmentOf}|${indexOf(t) - t.installmentNo!}`;
  const latest = new Map<string, number>();
  for (const t of parcels) latest.set(purchase(t), Math.max(latest.get(purchase(t)) ?? 0, indexOf(t)));
  return parcels.flatMap((t) => {
    const at = indexOf(t);
    const installmentNo = t.installmentNo! + target - at;
    if (at !== latest.get(purchase(t)) || at >= target || at < y * 12 + m - INSTALLMENT_STALE_MONTHS || installmentNo > t.installmentOf!) return [];
    // já está em outra fatura (parcelas antecipadas)
    if (parcels.some((o) => o.installmentNo === installmentNo && o.installmentOf === t.installmentOf
      && installmentBase(o.description) === installmentBase(t.description) && Math.abs(o.amountCents - t.amountCents) <= 100)) return [];
    const [ty, tm, td] = t.date.split('-').map(Number);
    return [{ last: t, installmentNo, dateISO: dayOfMonthISO(ty, tm - 1 + target - at, td) }];
  });
}

/** Datas da fatura: as gravadas (o banco corrige) ou, sem fatura ainda, as do cadastro do cartão. */
function datesOf(d: FinanceData, cardId: string, refMonth: number, refYear: number): { closingDate: string; dueDate: string } {
  const inv = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === refYear);
  if (inv) return inv;
  const card = d.accounts.find((a) => a.id === cardId);
  const closing = card?.closingDay ?? 1;
  return invoiceDates(refMonth, refYear, closing, card?.dueDay ?? closing);
}

/** A fatura só com o que o banco listou, mais as parcelas certas. */
function listedInvoiceView(d: FinanceData, cardId: string, month: number, year: number): InvoiceView {
  const refMonth = month + 1;
  const invoice = d.invoices.find((i) => i.accountId === cardId && i.refMonth === refMonth && i.refYear === year) ?? null;
  // estorno/crédito que veio do banco abate a fatura (entra com valor negativo).
  // Receita manual no cartão (ex.: "Ajuste de fatura") segue fora, como sempre.
  const posted = invoice
    ? d.transactions
      .filter((t) => t.cardInvoiceId === invoice.id && (t.kind === 'expense' || isImportedCardCredit(t)))
      .map((t) => (t.kind === 'expense' ? t : { ...t, amountCents: -t.amountCents }))
    : [];
  const transactionsCents = posted.reduce((s, t) => s + t.amountCents, 0);
  const { closingDate, dueDate } = datesOf(d, cardId, refMonth, year);
  const [prevMonth, prevYear] = month === 0 ? [12, year - 1] : [refMonth - 1, year];
  const prev = d.invoices.find((i) => i.accountId === cardId && i.refMonth === prevMonth && i.refYear === prevYear);
  // o banco pode fechar antes da data prevista: aí a seguinte já está recebendo compras
  const prevStillOpen = (!prev || prev.status === 'open') && d.today <= datesOf(d, cardId, prevMonth, prevYear).closingDate;
  // a parcela é certa: já conta no valor da fatura até o banco publicar o total
  const parcels = invoice?.status === 'paid' || invoice?.bankTotalCents != null ? [] : projectedInstallments(d, cardId, month, year);
  const postedCents = transactionsCents + parcels.reduce((s, p) => s + p.last.amountCents, 0);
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
    ...parcels.map((p) => ({
      key: `parc:${p.last.id}`, description: p.last.description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, ''), dateISO: p.dateISO,
      amountCents: p.last.amountCents, type: 'previsto' as const, projected: true,
      installmentNo: p.installmentNo, installmentOf: p.last.installmentOf,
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
    undetailedCents: 0,
    rows,
  };
}

/** diferença que não vale mostrar (arredondamento do banco) */
const UNDETAILED_MIN_CENTS = 100;

/**
 * A fatura de um mês. Na que ainda não fechou o banco demora a listar as compras, mas o
 * limite usado já conta todas: o que ele tem a mais que as faturas conhecidas é desta.
 */
export function computeInvoiceView(d: FinanceData, cardId: string, month: number, year: number): InvoiceView {
  const view = listedInvoiceView(d, cardId, month, year);
  const used = d.accounts.find((a) => a.id === cardId)?.bank?.balanceCents;
  if (used == null || view.phase === 'paid' || view.phase === 'upcoming' || view.invoice?.bankTotalCents != null) return view;

  const target = year * 12 + month;
  const known = d.invoices.filter((i) => i.accountId === cardId).map((i) => i.refYear * 12 + i.refMonth - 1);
  const parcels = d.transactions.filter((t) => t.accountId === cardId && t.installmentNo != null && t.installmentOf != null)
    .map((t) => t.refYear * 12 + t.refMonth - 1 + t.installmentOf! - t.installmentNo!);
  let others = 0;
  for (let at = Math.min(target, ...known); at <= Math.max(target, ...known, ...parcels); at += 1) {
    if (at === target) continue;
    const other = listedInvoiceView(d, cardId, at % 12, Math.floor(at / 12));
    // a anterior fechou e o banco ainda não publicou o total: a sobra é dela
    if (at < target && other.invoice && other.phase !== 'paid' && other.invoice.bankTotalCents == null) return view;
    others += other.dueCents;
  }
  const due = used - others;
  if (due - view.dueCents < UNDETAILED_MIN_CENTS) return view;
  // devendo tudo o que foi listado, ou mais: nada foi adiantado nesta fatura
  const paidCents = due >= view.totalCents ? 0 : view.paidCents;
  const totalCents = due + paidCents;
  const undetailedCents = totalCents - view.totalCents;
  // fixo do cartão que já devia ter vindo deve estar aí no meio: não conta duas vezes
  const dueFixos = view.rows.filter((r) => r.key.startsWith('proj:') && r.dateISO <= d.today).reduce((s, r) => s + r.amountCents, 0);
  return {
    ...view, totalCents, paidCents, dueCents: due, undetailedCents,
    postedCents: view.postedCents + undetailedCents, projectedCents: view.projectedCents + undetailedCents - Math.min(undetailedCents, dueFixos),
  };
}

/**
 * O que mostrar de um cartão hoje: a fatura do mês atual. A de um mês anterior só fica na
 * frente enquanto ainda tiver o que pagar nela; paga a atual, vem a próxima que já deve algo.
 */
export function cardNow(d: FinanceData, cardId: string): InvoiceView {
  const { y, m } = isoParts(d.today);
  const [old, last, current, next] = [-2, -1, 0, 1].map((o) => {
    const dt = new Date(y, m + o, 1);
    return computeInvoiceView(d, cardId, dt.getMonth(), dt.getFullYear());
  });
  return [old, last].find((v) => v.phase !== 'paid' && v.dueCents + v.projectedCents - v.postedCents > 0)
    ?? (current.phase === 'paid' && next.phase === 'open' && next.dueCents > 0 ? next : current);
}

/** Estorno/crédito no cartão vindo do banco (Open Finance) — abate o total da fatura. */
export const isImportedCardCredit = (t: Pick<Transaction, 'kind' | 'source'>): boolean =>
  t.kind === 'income' && t.source === 'import';
