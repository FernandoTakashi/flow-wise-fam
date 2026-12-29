import type { Account, CardInvoice, Transaction } from '@/types';
import { isImportedCardCredit } from './invoices';
import type { FinanceData } from './types';

/** Saldo de uma conta = saldo inicial + Σ movimentos `cleared` até `uptoISO`. */
export function accountBalance(acc: Account, txs: Transaction[], uptoISO: string, excludeId?: string): number {
  let total = acc.openingBalanceCents;
  for (const t of txs) {
    if (t.id === excludeId || t.accountId !== acc.id || t.status !== 'cleared' || t.date > uptoISO) continue;
    if (t.kind === 'income') total += t.amountCents;
    else if (t.kind === 'expense') total -= t.amountCents;
    // transfer: a direção vem do dado (transferCredit), não do tipo da conta —
    // permite transferência genérica entre quaisquer duas contas, não só pra cartão.
    else total += t.transferCredit ? t.amountCents : -t.amountCents;
  }
  return total;
}

/** Comprometido de um cartão = Σ despesas nas faturas em aberto. */
export function cardCommitted(cardId: string, txs: Transaction[], invs: CardInvoice[], excludeId?: string): number {
  const openIds = new Set(invs.filter((i) => i.accountId === cardId && i.status !== 'paid').map((i) => i.id));
  return txs
    .filter((t) => t.id !== excludeId && t.accountId === cardId && (t.kind === 'expense' || isImportedCardCredit(t))
      && t.cardInvoiceId && openIds.has(t.cardInvoiceId))
    .reduce((s, t) => s + (t.kind === 'expense' ? t.amountCents : -t.amountCents), 0);
}

export const spendingAccounts = (d: FinanceData): Account[] =>
  d.accounts.filter((a) => a.kind !== 'card' && !a.archived);

export const cards = (d: FinanceData): Account[] =>
  d.accounts.filter((a) => a.kind === 'card' && !a.archived);

export function accountBalanceCents(d: FinanceData, accountId: string, uptoISO?: string): number {
  const acc = d.accounts.find((a) => a.id === accountId);
  return acc ? accountBalance(acc, d.transactions, uptoISO ?? d.today) : 0;
}

export function cashBalanceCents(d: FinanceData, uptoISO?: string): number {
  return spendingAccounts(d).reduce((s, a) => s + accountBalance(a, d.transactions, uptoISO ?? d.today), 0);
}

/**
 * Limite do cartão: o do banco; sem banco, o cadastrado. null = ninguém informou.
 * O Nubank informa o limite máximo aprovado, não o que está em uso no cartão: aí
 * vale usado + livre, que é menor.
 */
export function cardLimitCents(d: FinanceData, cardId: string): number | null {
  const card = d.accounts.find((a) => a.id === cardId);
  if (!card?.bank) return card?.creditLimitCents ?? null;
  const { limitCents, availableCents, balanceCents } = card.bank;
  if (limitCents == null || availableCents == null || balanceCents == null) return limitCents;
  return Math.min(limitCents, availableCents + Math.max(0, balanceCents));
}

export function cardCommittedCents(d: FinanceData, cardId: string): number {
  const available = d.accounts.find((a) => a.id === cardId)?.bank?.availableCents;
  const limit = cardLimitCents(d, cardId);
  if (limit != null && available != null) return limit - available;
  return cardCommitted(cardId, d.transactions, d.invoices);
}

export function cardAvailableCents(d: FinanceData, cardId: string): number {
  return (cardLimitCents(d, cardId) ?? 0) - cardCommittedCents(d, cardId);
}
