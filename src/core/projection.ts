import { cards, cashBalanceCents } from './balances';
import { invoiceLeftCents } from './cashAhead';
import { computeInvoiceView, isImportedCardCredit } from './invoices';
import { totalInvestedCents } from './investments';
import { recurrenceOccurrences } from './recurrences';
import { monthSummary } from './summary';
import { isInMonth, isoParts } from '@/lib/dates';
import type { FinanceData } from './types';

export interface EverydaySpend {
  /** compras à vista no cartão, por mês */
  cardCents: number;
  /** pix/débito/dinheiro fora dos fixos, por mês */
  accountCents: number;
  /** quantos dos últimos 3 meses completos entraram na média */
  months: number;
}

export interface ProjectionRow {
  /** 0-11 */
  month: number;
  year: number;
  isCurrent: boolean;
  incomeCents: number;
  expenseCents: number;
  yieldCents: number;
  investedCents: number;
  /** pode ficar negativo: é o aviso de que falta dinheiro */
  cashCents: number;
  totalCents: number;
}

/**
 * Média mensal do gasto que não é fixo nem parcela, nos últimos 3 meses completos.
 * No cartão vale o mês da COMPRA: a fatura do mês em que a importação começou vem
 * incompleta. Parcelas ficam fora porque as futuras já estão lançadas nas faturas.
 */
export function everydaySpend(d: FinanceData): EverydaySpend {
  const cardIds = new Set(d.accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  const { y, m } = isoParts(d.today);
  let card = 0; let account = 0; let months = 0;
  for (let k = 1; k <= 3; k += 1) {
    const ref = new Date(y, m - k, 1);
    let monthCard = 0; let monthAccount = 0;
    for (const t of d.transactions) {
      if (t.recurrenceId || !isInMonth(t.date, ref.getMonth(), ref.getFullYear())) continue;
      if (cardIds.has(t.accountId)) {
        if ((t.installmentOf ?? 0) > 1) continue;
        if (t.kind === 'expense') monthCard += t.amountCents;
        else if (isImportedCardCredit(t)) monthCard -= t.amountCents;
      } else if (t.kind === 'expense' && t.status === 'cleared') {
        monthAccount += t.amountCents;
      }
    }
    if (monthCard <= 0 && monthAccount <= 0) continue;
    card += Math.max(monthCard, 0); account += monthAccount; months += 1;
  }
  return {
    cardCents: months ? Math.round(card / months) : 0,
    accountCents: months ? Math.round(account / months) : 0,
    months,
  };
}

/** Mês corrente + `horizon` meses. Parte do saldo de hoje e soma só o que ainda falta acontecer. */
export function projection(d: FinanceData, horizon: number): ProjectionRow[] {
  const { y: startYear, m: startMonth, d: day } = isoParts(d.today);
  const spend = everydaySpend(d);
  const everyday = spend.cardCents + spend.accountCents;

  const monthlyRate = (d.settings?.defaultYieldBps ?? 0) / 10000;

  let cash = cashBalanceCents(d);
  let invested = totalInvestedCents(d);
  const rows: ProjectionRow[] = [];

  for (let i = 0; i <= horizon; i += 1) {
    const ref = new Date(startYear, startMonth + i, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();
    const yieldCents = invested > 0 ? Math.round(invested * monthlyRate) : 0;

    let income: number; let expense: number;       // o que falta acontecer
    let doneIncome = 0; let doneExpense = 0;       // o que já está no saldo (só pra exibir)
    if (i === 0) {
      const cur = monthSummary(d, month, year);
      const daysInMonth = new Date(year, month + 1, 0).getDate();
      income = cur.pendingIncomeCents;
      // a fatura do mês passado vence no começo deste: se ainda não foi paga, sai agora
      const last = new Date(year, month - 1, 1);
      const lastInvoices = cards(d).reduce((s, c) => s + invoiceLeftCents(computeInvoiceView(d, c.id, last.getMonth(), last.getFullYear())), 0);
      // do gasto do dia a dia, só os dias que ainda restam no mês
      expense = cur.pendingExpenseCents + lastInvoices + Math.round((everyday * (daysInMonth - day)) / daysInMonth);
      doneIncome = cur.incomeRealizedCents; doneExpense = cur.expenseRealizedCents;
    } else {
      // recurrenceOccurrences para na última parcela dos empréstimos
      const occ = recurrenceOccurrences(d, month, year).filter((o) => o.status !== 'paid');
      income = occ.filter((o) => o.recurrence.kind === 'income').reduce((s, o) => s + o.amountCents, 0);
      const fixed = occ.filter((o) => o.recurrence.kind === 'expense' && !o.onCard).reduce((s, o) => s + o.amountCents, 0);
      const invoices = cards(d).reduce((s, c) => s + computeInvoiceView(d, c.id, month, year).projectedCents, 0);
      expense = fixed + invoices + everyday;
      invested += yieldCents;
    }
    cash += income - expense;

    rows.push({
      month, year, isCurrent: i === 0,
      incomeCents: doneIncome + income, expenseCents: doneExpense + expense,
      yieldCents, investedCents: invested, cashCents: cash, totalCents: cash + invested,
    });
  }
  return rows;
}
