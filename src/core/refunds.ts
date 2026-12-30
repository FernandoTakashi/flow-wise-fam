// Compra cancelada: o banco manda a devolução como outro lançamento, às vezes sem o nome da
// loja e às vezes em outra fatura. Aqui cada devolução encontra a compra dela.
import { daysBetween } from '@/lib/dates';
import type { Account, Transaction } from '@/types';
import { placeKey } from './places';

/** loja nenhuma devolve depois disso */
const MAX_DAYS = 180;
/** "Estorno de compra", sem dizer de onde */
const NAMELESS = /^(cancelamento|estorno|devolu\S+)( parcial)?( d[ea] compra)?$/i;

/**
 * Liga cada devolução no cartão à compra: mesmo lugar e valor que caiba nela, ou, quando o
 * banco não diz o lugar, exatamente o mesmo valor. Sem par, continua só abatendo a fatura.
 * A devolução segue a compra na categoria e em de quem é; o mês continua sendo o do banco.
 */
export function linkRefunds(transactions: Transaction[], accounts: Pick<Account, 'id' | 'kind'>[]): Transaction[] {
  const cardIds = new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  const onCard = transactions.filter((t) => cardIds.has(t.accountId) && t.source === 'import' && t.amountCents > 0);
  const refunds = onCard.filter((t) => t.kind === 'income').sort((a, b) => a.date.localeCompare(b.date));
  if (refunds.length === 0) return transactions;
  const purchases = onCard.filter((t) => t.kind === 'expense').map((t) => ({ t, key: placeKey(t.description) }));

  const purchaseOf = new Map<string, Transaction>();
  const returned = new Map<string, number>();
  for (const r of refunds) {
    const nameless = NAMELESS.test(r.description.trim());
    const key = placeKey(r.description);
    if (!nameless && !key) continue;
    const found = purchases.filter((p) => p.t.accountId === r.accountId && p.t.date <= r.date && daysBetween(p.t.date, r.date) <= MAX_DAYS
      && (nameless ? p.t.amountCents === r.amountCents && !returned.has(p.t.id)
        : p.key === key && p.t.amountCents - (returned.get(p.t.id) ?? 0) >= r.amountCents))
      .sort((a, b) => Number(b.t.amountCents === r.amountCents) - Number(a.t.amountCents === r.amountCents) || b.t.date.localeCompare(a.t.date));
    // sem nome e com duas lojas no mesmo valor, seria chute
    if (found.length === 0 || (nameless && new Set(found.map((p) => p.key ?? p.t.id)).size > 1)) continue;
    const { t } = found[0];
    purchaseOf.set(r.id, t);
    returned.set(t.id, (returned.get(t.id) ?? 0) + r.amountCents);
  }

  return transactions.map((t) => {
    const back = returned.get(t.id);
    if (back) return { ...t, refundedCents: back };
    const p = purchaseOf.get(t.id);
    if (!p) return t;
    const unmarked = !t.otherPersonId && t.otherCents == null;
    // de compra dividida não dá pra saber de quem é a parte devolvida
    const follows = unmarked && (p.otherCents == null || p.otherCents === 0);
    return {
      ...t, refundOf: p.id, categoryId: t.categoryChosen ? t.categoryId : p.categoryId ?? t.categoryId,
      ...(follows ? { otherPersonId: p.otherPersonId, otherCents: p.otherCents } : {}),
    };
  });
}

/** Compras pelo que custaram de verdade: a cancelada some e a devolvida em parte fica com o resto. */
export const netOfRefunds = (spend: Transaction[]): Transaction[] => spend.flatMap((t) => {
  if (t.refundOf) return [];
  if (!t.refundedCents || t.amountCents <= 0) return [t];
  const amountCents = t.amountCents - t.refundedCents;
  return amountCents > 0 ? [{ ...t, amountCents }] : [];
});

export const isCancelled = (t: Pick<Transaction, 'amountCents' | 'refundedCents'>): boolean => (t.refundedCents ?? 0) >= t.amountCents && !!t.refundedCents;
