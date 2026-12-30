import { cards, cashBalanceCents } from './balances';
import { invoiceLeftCents } from './cashAhead';
import { computeInvoiceView } from './invoices';
import { heldCents, invoiceShare } from './othersBalance';
import { recurrenceOccurrences } from './recurrences';
import { monthSummary } from './summary';
import { isoParts } from '@/lib/dates';
import type { FinanceData } from './types';

export interface ProjectionRow {
  /** 0-11 */
  month: number;
  year: number;
  incomeCents: number;
  expenseCents: number;
  /** pode ficar negativo: é o aviso de que falta dinheiro */
  cashCents: number;
}

/**
 * Mês corrente + `horizon` meses. Parte do saldo de hoje e soma só o que já se sabe que falta
 * acontecer: fixos, faturas e parcelas. Compra que ainda não existe não entra.
 */
export function projection(d: FinanceData, horizon: number): ProjectionRow[] {
  const { y: startYear, m: startMonth } = isoParts(d.today);

  // o que se guarda de outra pessoa não é nosso, mas a fatura dela sai da nossa conta
  let cash = cashBalanceCents(d) - heldCents(d);
  const rows: ProjectionRow[] = [];

  for (let i = 0; i <= horizon; i += 1) {
    const ref = new Date(startYear, startMonth + i, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();

    let income: number; let expense: number;       // o que falta acontecer
    let theirs = 0;
    let doneIncome = 0; let doneExpense = 0;       // o que já está no saldo (só pra exibir)
    if (i === 0) {
      const cur = monthSummary(d, month, year);
      income = cur.pendingIncomeCents;
      theirs = cur.othersPendingCents;
      // a fatura do mês passado vence no começo deste: se ainda não foi paga, sai agora
      const last = new Date(year, month - 1, 1);
      const lastInvoices = cards(d).reduce((s, c) => s + invoiceLeftCents(computeInvoiceView(d, c.id, last.getMonth(), last.getFullYear())), 0);
      expense = cur.pendingExpenseCents + lastInvoices;
      doneIncome = cur.incomeRealizedCents; doneExpense = cur.expenseRealizedCents;
    } else {
      // recurrenceOccurrences para na última parcela dos empréstimos
      const occ = recurrenceOccurrences(d, month, year).filter((o) => o.status !== 'paid');
      income = occ.filter((o) => o.recurrence.kind === 'income').reduce((s, o) => s + o.amountCents, 0);
      const fixed = occ.filter((o) => o.recurrence.kind === 'expense' && !o.onCard).reduce((s, o) => s + o.amountCents, 0);
      let invoices = 0;
      for (const c of cards(d)) {
        const v = computeInvoiceView(d, c.id, month, year);
        const part = invoiceShare(d, c.id, v).theirProjectedCents;
        invoices += v.projectedCents - part;
        theirs += part;
      }
      expense = fixed + invoices;
    }
    cash += income - expense - theirs;

    rows.push({
      month, year,
      incomeCents: doneIncome + income, expenseCents: doneExpense + expense,
      cashCents: cash,
    });
  }
  return rows;
}
