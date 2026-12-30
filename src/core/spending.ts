// Gasto por competência: compra no cartão conta no mês da FATURA em que entrou.
import type { Account, Transaction } from '@/types';
import { ownShare } from './others';

type SpendAccount = Pick<Account, 'id' | 'kind' | 'otherPersonId'>;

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

/** As entradas que são nossas; Pix que alguém só guarda não é renda. */
export const incomeTx = (transactions: Transaction[], accounts: SpendAccount[]): Transaction[] =>
  ownShare(transactions.filter(incomeFilter(accounts)), accounts);

/** Tudo que conta como gasto nosso, com o estorno do cartão entrando negativo (devolve o que foi gasto). */
export function spendTx(transactions: Transaction[], accounts: SpendAccount[]): Transaction[] {
  const counts = spendFilter(accounts);
  const cardIds = new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  return ownShare(transactions, accounts).flatMap((t) => {
    if (counts(t)) return [t];
    return t.kind === 'income' && t.source === 'import' && cardIds.has(t.accountId) ? [{ ...t, amountCents: -t.amountCents }] : [];
  });
}
