import { cards, cashBalanceCents } from './balances';
import { computeInvoiceView } from './invoices';
import { recurrenceOccurrences } from './recurrences';
import { ownShare } from './others';
import { invoiceShare } from './othersBalance';
import { incomeTx } from './spending';
import type { FinanceData, MonthSummary } from './types';

/** Resumo do mês: realizado por competência + pendências (fixos, faturas, previstos). */
export function monthSummary(d: FinanceData, month: number, year: number): MonthSummary {
  const cardIds = new Set(cards(d).map((c) => c.id));
  const refTx = d.transactions.filter((t) => t.refMonth === month + 1 && t.refYear === year);

  const incomeRealizedCents = incomeTx(refTx, d.accounts).reduce((s, t) => s + t.amountCents, 0);
  const directExpenseRealized = ownShare(refTx, d.accounts)
    .filter((t) => t.kind === 'expense' && t.status === 'cleared' && !cardIds.has(t.accountId))
    .reduce((s, t) => s + t.amountCents, 0);

  let cardBillCents = 0;
  let cardOpenCents = 0;
  let cardPaidCents = 0;
  let projectedCardCents = 0;
  let othersPendingCents = 0;
  for (const card of cards(d)) {
    const v = computeInvoiceView(d, card.id, month, year);
    // vale o total do banco: ele não detalha parcela de compra mais velha que o histórico
    const theirs = invoiceShare(d, card.id, v);
    const ours = v.totalCents - theirs.theirCents;
    // da parte de outra pessoa só interessa o que ainda sai da nossa conta
    const oursOpen = theirs.theirCents === 0 ? v.dueCents : Math.max(0, Math.min(v.dueCents, ours));
    const fixosLeft = v.projectedCents - v.postedCents;
    const theirFixos = theirs.theirProjectedCents - theirs.theirCents;
    cardBillCents += ours;
    cardOpenCents += oursOpen;
    // o que já foi pago da fatura (inteira ou adiantado) conta como gasto realizado
    cardPaidCents += ours - oursOpen;
    projectedCardCents += fixosLeft - theirFixos;
    othersPendingCents += v.dueCents - oursOpen + theirFixos;
  }

  const occ = recurrenceOccurrences(d, month, year).filter((o) => o.status !== 'paid');
  const pendingIncomeCents = occ.filter((o) => o.recurrence.kind === 'income').reduce((s, o) => s + o.amountCents, 0);
  const pendingNonCardExpense = occ
    .filter((o) => o.recurrence.kind === 'expense' && !o.onCard)
    .reduce((s, o) => s + o.amountCents, 0);
  const pendingBoletos = refTx
    .filter((t) => t.kind === 'expense' && t.status === 'pending' && !cardIds.has(t.accountId) && !t.recurrenceId)
    .reduce((s, t) => s + t.amountCents, 0);

  const cashBalance = cashBalanceCents(d);
  const pendingExpenseCents = pendingNonCardExpense + pendingBoletos + cardOpenCents + projectedCardCents;

  return {
    incomeRealizedCents,
    expenseRealizedCents: directExpenseRealized + cardPaidCents,
    pendingIncomeCents,
    pendingExpenseCents,
    cardBillCents,
    cardOpenCents,
    cashBalanceCents: cashBalance,
    othersPendingCents,
  };
}
