import { addDaysISO, isoParts } from '@/lib/dates';
import { accountLabel } from './banks';
import { cards, cashBalanceCents } from './balances';
import { computeInvoiceView } from './invoices';
import { recurrenceOccurrences } from './recurrences';
import type { FinanceData, InvoiceView } from './types';

export interface CashEvent {
  key: string;
  label: string;
  dateISO: string;
  /** entra positivo, sai negativo */
  cents: number;
  late: boolean;
}

export interface CashAhead {
  /** quanto dá pra gastar sem faltar pra nenhuma conta; negativo = quanto falta */
  freeCents: number;
  startCents: number;
  /** o que acontece até o ponto mais apertado, em ordem */
  events: CashEvent[];
  /** a entrada que alivia; null = nenhuma prevista */
  next: CashEvent | null;
}

/** cobre um ciclo inteiro de salário e fatura */
const HORIZON_DAYS = 35;
/** conta vencida há mais tempo que isso não é mais tratada como dinheiro que vai sair */
const LATE_EXPENSE_DAYS = 30;
/** entrada atrasada além disso não conta: pode não vir */
const LATE_INCOME_DAYS = 5;

/** O que ainda vai sair pela fatura: o que falta pagar + os fixos que ainda caem nela. */
export const invoiceLeftCents = (v: InvoiceView): number => v.dueCents + v.projectedCents - v.postedCents;

/**
 * Anda dia a dia a partir do saldo de hoje e acha o ponto mais apertado antes de o
 * dinheiro voltar a entrar. Não depende do mês em que cada conta é classificada.
 */
export function cashAhead(d: FinanceData): CashAhead {
  const { y, m } = isoParts(d.today);
  const until = addDaysISO(d.today, HORIZON_DAYS);
  const events: CashEvent[] = [];
  const add = (key: string, label: string, dateISO: string, cents: number) => {
    if (cents !== 0 && dateISO <= until) events.push({ key, label, dateISO, cents, late: dateISO < d.today });
  };

  for (let o = -2; o <= 2; o += 1) {
    const ref = new Date(y, m + o, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();
    for (const card of cards(d)) {
      const v = computeInvoiceView(d, card.id, month, year);
      add(`f:${card.id}:${v.dueISO}`, `Fatura ${accountLabel(card)}`, v.dueISO, -invoiceLeftCents(v));
    }
    for (const occ of recurrenceOccurrences(d, month, year)) {
      if (occ.status === 'paid' || occ.onCard) continue;
      const income = occ.recurrence.kind === 'income';
      if (occ.dueDateISO < addDaysISO(d.today, -(income ? LATE_INCOME_DAYS : LATE_EXPENSE_DAYS))) continue;
      add(`r:${occ.recurrence.id}:${occ.dueDateISO}`, occ.recurrence.description, occ.dueDateISO, income ? occ.amountCents : -occ.amountCents);
    }
  }
  // débito que o banco já agendou e não é nenhum fixo conhecido
  const cardIds = new Set(cards(d).map((c) => c.id));
  for (const t of d.transactions) {
    if (t.status !== 'pending' || t.kind !== 'expense' || t.recurrenceId || cardIds.has(t.accountId) || t.date < d.today) continue;
    add(`t:${t.id}`, t.description || 'Débito agendado', t.date, -t.amountCents);
  }
  // no mesmo dia a conta sai antes: é o cenário seguro
  events.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.cents - b.cents);

  const startCents = cashBalanceCents(d);
  let balance = startCents;
  let freeCents = startCents;
  let tightest = 0;
  events.forEach((e, i) => {
    balance += e.cents;
    if (balance < freeCents) { freeCents = balance; tightest = i + 1; }
  });
  return {
    freeCents, startCents,
    events: events.slice(0, tightest),
    next: events.slice(tightest).find((e) => e.cents > 0) ?? null,
  };
}
