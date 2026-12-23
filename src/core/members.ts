import type { Transaction, UUID } from '@/types';
import { spendFilter } from './spending';
import type { FinanceData, MemberSpend } from './types';

/** "Quem gastou" de um lançamento: id do membro, os dois juntos ou ninguém definido. */
export const WHO_JOINT = 'joint';
export const WHO_NONE = 'none';
export const whoOf = (t: Pick<Transaction, 'shared' | 'memberId'>): string =>
  (t.shared ? WHO_JOINT : t.memberId ?? WHO_NONE);
export const whoPatch = (who: string): { memberId: UUID | null; shared: boolean } => ({
  memberId: who === WHO_JOINT || who === WHO_NONE ? null : who, shared: who === WHO_JOINT,
});

/**
 * Gasto individual do mês (competência): despesas NÃO compartilhadas, por quem
 * pagou. As compartilhadas ficam de fora — vão para jointSpendCents.
 */
export function spendByMember(d: FinanceData, month: number, year: number): MemberSpend[] {
  const counts = spendFilter(d.accounts);
  const totals: Record<string, number> = {};
  for (const t of d.transactions) {
    if (!counts(t) || t.shared) continue;
    if (t.refMonth !== month + 1 || t.refYear !== year) continue;
    if (t.memberId) totals[t.memberId] = (totals[t.memberId] ?? 0) + t.amountCents;
  }
  return d.members
    .map((m) => ({ memberId: m.userId, totalCents: totals[m.userId] ?? 0 }))
    .sort((a, b) => b.totalCents - a.totalCents);
}

/** Total gasto "em conjunto" no mês (despesas marcadas como compartilhadas). */
export function jointSpendCents(d: FinanceData, month: number, year: number): number {
  const counts = spendFilter(d.accounts);
  return d.transactions
    .filter((t) => counts(t) && t.shared
      && t.refMonth === month + 1 && t.refYear === year)
    .reduce((s, t) => s + t.amountCents, 0);
}

/** Gasto do mês sem ninguém definido (o normal: o banco não diz quem gastou). */
export function unassignedSpendCents(d: FinanceData, month: number, year: number): number {
  const counts = spendFilter(d.accounts);
  return d.transactions
    .filter((t) => counts(t) && whoOf(t) === WHO_NONE && t.refMonth === month + 1 && t.refYear === year)
    .reduce((s, t) => s + t.amountCents, 0);
}
