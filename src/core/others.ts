// O que passa pela carteira mas é de outra pessoa: um cartão que ela usa ou um Pix que alguém
// só guarda. O banco continua certo; isto só diz que parte de cada lançamento não é nossa.
import type { Account, Transaction, UUID } from '@/types';

export type Owned = Pick<Transaction, 'accountId' | 'kind' | 'amountCents' | 'otherPersonId' | 'otherCents'>;
type MarkedAccount = Pick<Account, 'id' | 'otherPersonId'>;

/** Valor de "Quem gastou" quando é alguém de fora da carteira. */
const PREFIX = 'other:';
export const otherWho = (personId: UUID): string => `${PREFIX}${personId}`;
export const personOfWho = (who: string): UUID | null => (who.startsWith(PREFIX) ? who.slice(PREFIX.length) : null);

/**
 * De quem é e quanto. A marca do lançamento vale mais que a do cartão, e parte zero quer
 * dizer "este é nosso", mesmo no cartão que outra pessoa usa.
 */
export function theirPart(accounts: MarkedAccount[]): (t: Owned) => { personId: UUID; cents: number } | null {
  const userOf = new Map(accounts.flatMap((a) => (a.otherPersonId ? [[a.id, a.otherPersonId] as const] : [])));
  return (t) => {
    if (t.kind === 'transfer' || t.otherCents === 0) return null;
    if (t.otherPersonId) return { personId: t.otherPersonId, cents: Math.min(t.otherCents ?? t.amountCents, t.amountCents) };
    const user = userOf.get(t.accountId);
    return user ? { personId: user, cents: t.amountCents } : null;
  };
}

/** O lançamento é inteiro de outra pessoa: não tem categoria nossa. */
export const allTheirs = (accounts: MarkedAccount[]): ((t: Owned) => boolean) => {
  const part = theirPart(accounts);
  return (t) => { const theirs = part(t); return !!theirs && theirs.cents > 0 && theirs.cents === t.amountCents; };
};

/** Só a nossa parte de cada lançamento; o que é todo de outra pessoa sai da lista. */
export function ownShare(transactions: Transaction[], accounts: MarkedAccount[]): Transaction[] {
  const part = theirPart(accounts);
  return transactions.flatMap((t) => {
    const theirs = part(t);
    if (!theirs || theirs.cents === 0) return [t];
    const amountCents = t.amountCents - theirs.cents;
    return amountCents > 0 ? [{ ...t, amountCents, otherPersonId: null, otherCents: 0 }] : [];
  });
}

/** Lançamento de conta fixa pago junto com dinheiro de outra pessoa: vale só a parte que é da conta. */
export const ownOfEntry = (t: Owned): number => t.amountCents - (theirPart([])(t)?.cents ?? 0);

type Parcel = Pick<Transaction, 'description' | 'installmentNo' | 'installmentOf' | 'refMonth' | 'refYear'>;

export const installmentBase = (description: string): string => description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '').trim().toUpperCase();
/** Cada parcela da mesma compra cai uma fatura depois da outra: isso identifica a compra. Null = à vista. */
export const purchaseKey = (t: Parcel): string | null => (t.installmentNo != null && (t.installmentOf ?? 0) > 1
  ? `${installmentBase(t.description)}|${t.installmentOf}|${t.refYear * 12 + t.refMonth - 1 - t.installmentNo}` : null);

/** Parcela que chega depois é da mesma pessoa que as outras da compra, e tem o mesmo nome. */
export function spreadMarks(transactions: Transaction[]): Transaction[] {
  return spreadNames(spreadOwners(transactions));
}

function spreadNames(transactions: Transaction[]): Transaction[] {
  const named = new Map<string, Transaction>();
  const keyOf = (t: Transaction) => { const k = t.source === 'import' && purchaseKey(t); return k && `${t.accountId}|${k}`; };
  for (const t of transactions) {
    const key = t.note && keyOf(t);
    if (key && (named.get(key)?.date ?? '') <= t.date) named.set(key, t);
  }
  if (named.size === 0) return transactions;
  return transactions.map((t) => (t.note ? t : { ...t, note: named.get(keyOf(t) || '')?.note ?? null }));
}

function spreadOwners(transactions: Transaction[]): Transaction[] {
  const keyOf = (t: Transaction) => { const k = purchaseKey(t); return k && `${t.accountId}|${k}`; };
  const marked = new Map<string, Transaction>();
  const at = (t: Transaction) => t.refYear * 12 + t.refMonth;
  for (const t of transactions) {
    const key = (t.otherPersonId || t.otherCents === 0) && keyOf(t);
    // mês fechado guarda a marca antiga: vale a da parcela mais nova
    if (key && at(t) >= at(marked.get(key) ?? t)) marked.set(key, t);
  }
  if (marked.size === 0) return transactions;
  return transactions.map((t) => {
    if (t.otherPersonId || t.otherCents != null) return t;
    const from = marked.get(keyOf(t) ?? '');
    return from ? { ...t, otherPersonId: from.otherPersonId, otherCents: from.otherCents } : t;
  });
}
