import { addDaysISO, isoParts } from '@/lib/dates';
import { accountLabel } from './banks';
import { cards, cashBalanceCents } from './balances';
import { computeInvoiceView } from './invoices';
import { txName } from './names';
import { heldCents } from './othersBalance';
import { recurrenceOccurrences } from './recurrences';
import type { FinanceData, InvoiceView } from './types';

export interface CashEvent {
  key: string;
  /** de onde vem: fatura do cartão, conta fixa ou débito que o banco já agendou */
  source: 'invoice' | 'fixo' | 'scheduled';
  /** id do cartão, da recorrência ou do lançamento */
  id: string;
  /** mês (0-11) e ano a que a fatura ou o fixo pertence */
  month: number;
  year: number;
  label: string;
  dateISO: string;
  /** entra positivo, sai negativo */
  cents: number;
  late: boolean;
}

export interface CashAhead {
  /** quanto dá pra gastar sem faltar pra nenhuma conta; negativo = quanto falta */
  freeCents: number;
  /** o que há nas contas, já sem o dinheiro guardado de outras pessoas */
  startCents: number;
  heldCents: number;
  /** o que acontece até o ponto mais apertado, em ordem */
  events: CashEvent[];
  /** a entrada que alivia; null = nenhuma prevista */
  next: CashEvent | null;
  /** o resto do que se conhece no horizonte, tirando `events` e `next` */
  later: CashEvent[];
}

/** cobre um ciclo inteiro de salário e fatura */
const HORIZON_DAYS = 35;
/** conta vencida há mais tempo que isso não é mais tratada como dinheiro que vai sair */
const LATE_EXPENSE_DAYS = 30;
/** entrada atrasada além disso não conta: pode não vir */
const LATE_INCOME_DAYS = 5;

/** O que ainda vai sair pela fatura: o que falta pagar + os fixos que ainda caem nela. */
export const invoiceLeftCents = (v: InvoiceView): number => v.dueCents + v.projectedCents - v.postedCents;

/** O saldo de hoje e tudo que já se sabe que entra ou sai até `until`, em ordem. */
export function cashPath(d: FinanceData, until: string): { startCents: number; heldCents: number; events: CashEvent[] } {
  const { y, m } = isoParts(d.today);
  const end = isoParts(until);
  const events: CashEvent[] = [];
  const add = (e: Omit<CashEvent, 'key' | 'late'>) => {
    if (e.cents !== 0 && e.dateISO <= until) events.push({ ...e, key: `${e.source}:${e.id}:${e.dateISO}`, late: e.dateISO < d.today });
  };

  // a fatura de um mês pode vencer no seguinte
  for (let o = -2; o <= (end.y - y) * 12 + end.m - m + 1; o += 1) {
    const ref = new Date(y, m + o, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();
    for (const card of cards(d)) {
      const v = computeInvoiceView(d, card.id, month, year);
      add({ source: 'invoice', id: card.id, month, year, label: `Fatura ${accountLabel(card)}`, dateISO: v.dueISO, cents: -invoiceLeftCents(v) });
    }
    for (const occ of recurrenceOccurrences(d, month, year)) {
      if (occ.status === 'paid' || occ.onCard) continue;
      const income = occ.recurrence.kind === 'income';
      if (occ.dueDateISO < addDaysISO(d.today, -(income ? LATE_INCOME_DAYS : LATE_EXPENSE_DAYS))) continue;
      add({
        source: 'fixo', id: occ.recurrence.id, month, year, label: occ.recurrence.description,
        dateISO: occ.dueDateISO, cents: income ? occ.amountCents : -occ.amountCents,
      });
    }
  }
  // débito que o banco já agendou e não é nenhum fixo conhecido
  const cardIds = new Set(cards(d).map((c) => c.id));
  for (const t of d.transactions) {
    if (t.status !== 'pending' || t.kind !== 'expense' || t.recurrenceId || cardIds.has(t.accountId) || t.date < d.today) continue;
    add({
      source: 'scheduled', id: t.id, month: t.refMonth - 1, year: t.refYear,
      label: t.description || t.note ? txName(t) : 'Débito agendado', dateISO: t.date, cents: -t.amountCents,
    });
  }
  // no mesmo dia a conta sai antes: é o cenário seguro
  events.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.cents - b.cents);

  const held = heldCents(d);
  return { startCents: cashBalanceCents(d) - held, heldCents: held, events };
}

/**
 * Anda dia a dia a partir do saldo de hoje e acha o ponto mais apertado antes de o
 * dinheiro voltar a entrar. Não depende do mês em que cada conta é classificada.
 */
export function cashAhead(d: FinanceData): CashAhead {
  const { startCents, heldCents: held, events } = cashPath(d, addDaysISO(d.today, HORIZON_DAYS));
  let balance = startCents;
  let freeCents = startCents;
  let tightest = 0;
  events.forEach((e, i) => {
    balance += e.cents;
    if (balance < freeCents) { freeCents = balance; tightest = i + 1; }
  });
  const next = events.slice(tightest).find((e) => e.cents > 0) ?? null;
  return {
    freeCents, startCents, heldCents: held, events: events.slice(0, tightest), next,
    later: events.slice(tightest).filter((e) => e !== next),
  };
}
