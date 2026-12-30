// Gasto por competência: compra no cartão conta no mês da FATURA em que entrou.
import { isoParts } from '@/lib/dates';
import type { Account, Transaction } from '@/types';

/**
 * Despesa que conta como gasto do mês da sua competência. No cartão, tudo que
 * está na fatura conta — inclusive a parcela que o banco ainda não confirmou
 * (`pending`), que já faz parte do valor dela. Fora do cartão, só o realizado.
 */
export function spendFilter(accounts: Pick<Account, 'id' | 'kind'>[]): (t: Transaction) => boolean {
  const cardIds = new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  return (t) => t.kind === 'expense' && (t.status === 'cleared' || cardIds.has(t.accountId));
}

/** Dinheiro que entrou de verdade. Crédito no cartão é estorno ou desconto: abate o gasto. */
export function incomeFilter(accounts: Pick<Account, 'id' | 'kind'>[]): (t: Transaction) => boolean {
  const cardIds = new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  return (t) => t.kind === 'income' && t.status === 'cleared' && !cardIds.has(t.accountId);
}

/** Tudo que conta como gasto, com o estorno do cartão entrando negativo (devolve o que foi gasto). */
export function spendTx(transactions: Transaction[], accounts: Pick<Account, 'id' | 'kind'>[]): Transaction[] {
  const counts = spendFilter(accounts);
  const cardIds = new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  return transactions.flatMap((t) => {
    if (counts(t)) return [t];
    return t.kind === 'income' && t.source === 'import' && cardIds.has(t.accountId) ? [{ ...t, amountCents: -t.amountCents }] : [];
  });
}

const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m, d));
  return dt.toISOString().slice(0, 10);
};
const nextDay = (dayISO: string) => { const { y, m, d } = isoParts(dayISO); return iso(y, m, d + 1); };

/**
 * Despesa acumulada dia a dia. Por competência, a fatura traz compras de antes
 * do período (entram no primeiro dia) e parcelas de depois (o gráfico se
 * estende até elas): o último ponto é sempre o total das despesas.
 */
export function cumulativeSpend(
  expenses: Pick<Transaction, 'date' | 'amountCents'>[], startISO: string, endISO: string,
): { dayISO: string; totalCents: number }[] {
  const daily = new Map<string, number>();
  let last = endISO;
  for (const t of expenses) {
    const day = t.date < startISO ? startISO : t.date;
    if (day > last) last = day;
    daily.set(day, (daily.get(day) ?? 0) + t.amountCents);
  }
  const out: { dayISO: string; totalCents: number }[] = [];
  let totalCents = 0;
  for (let day = startISO; day <= last; day = nextDay(day)) {
    totalCents += daily.get(day) ?? 0;
    out.push({ dayISO: day, totalCents });
  }
  return out;
}
