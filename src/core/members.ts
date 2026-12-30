import type { Account, Transaction, UUID } from '@/types';
import { otherWho, theirPart } from './others';
import { spendTx } from './spending';
import type { FinanceData, MemberSpend } from './types';

/** "Quem gastou": quem a pessoa escolheu; sem escolha, o dono da conta ou do cartão. */
export const WHO_JOINT = 'joint';
export const WHO_NONE = 'none';
export type WhoOf = (t: Pick<Transaction, 'shared' | 'memberId' | 'accountId' | 'kind' | 'amountCents' | 'otherPersonId' | 'otherCents'>) => string;
export function whoOf(accounts: Pick<Account, 'id' | 'bank' | 'otherPersonId'>[]): WhoOf {
  const owner = new Map(accounts.map((a) => [a.id, a.bank?.ownerId ?? null]));
  const part = theirPart(accounts);
  return (t) => {
    const theirs = part(t);
    // dividido com alguém de fora: a nossa parte continua sendo de quem gastou
    if (theirs && theirs.cents === t.amountCents) return otherWho(theirs.personId);
    return (t.shared ? WHO_JOINT : t.memberId ?? owner.get(t.accountId) ?? WHO_NONE);
  };
}
export const whoPatch = (who: string): { memberId: UUID | null; shared: boolean } => ({
  memberId: who === WHO_JOINT || who === WHO_NONE ? null : who, shared: who === WHO_JOINT,
});

/**
 * Gasto individual do mês (competência): despesas NÃO compartilhadas, por quem
 * pagou. As compartilhadas ficam de fora — vão para jointSpendCents.
 */
export function spendByMember(d: FinanceData, month: number, year: number): MemberSpend[] {
  const totals: Record<string, number> = {};
  const who = whoOf(d.accounts);
  for (const t of spendTx(d.transactions, d.accounts)) {
    if (t.shared) continue;
    if (t.refMonth !== month + 1 || t.refYear !== year) continue;
    totals[who(t)] = (totals[who(t)] ?? 0) + t.amountCents;
  }
  return d.members
    .map((m) => ({ memberId: m.userId, totalCents: totals[m.userId] ?? 0 }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/** Total gasto "em conjunto" no mês (despesas marcadas como compartilhadas). */
export function jointSpendCents(d: FinanceData, month: number, year: number): number {
  return spendTx(d.transactions, d.accounts)
    .filter((t) => t.shared
      && t.refMonth === month + 1 && t.refYear === year)
    .reduce((s, t) => s + t.amountCents, 0);
}

/** Gasto do mês sem ninguém definido: conta que não veio de um banco conectado. */
export function unassignedSpendCents(d: FinanceData, month: number, year: number): number {
  const who = whoOf(d.accounts);
  return spendTx(d.transactions, d.accounts)
    .filter((t) => who(t) === WHO_NONE && t.refMonth === month + 1 && t.refYear === year)
    .reduce((s, t) => s + t.amountCents, 0);
}
