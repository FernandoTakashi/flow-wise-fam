import { accountLabel, BANK_NAME, bankKey, type InvoiceView } from '@/core';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import type { Account, UUID } from '@/types';

export const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** "Nubank de Ana": conta corrente pelo banco e o dono; cartão pelo banco e a categoria. */
export function accountTitle(a: Account, memberName: (id?: UUID | null) => string): string {
  const bank = bankKey(a);
  if (a.kind === 'card' || !a.bank || bank === 'outro') return accountLabel(a);
  return a.bank.ownerId ? `${BANK_NAME[bank]} de ${firstName(memberName(a.bank.ownerId))}` : BANK_NAME[bank];
}

/** "vence 6 jan", "venceu 6 jan", "já paga" */
export function invoiceWhen(v: InvoiceView): string {
  if (v.phase === 'paid') return 'já paga';
  return `${v.phase === 'late' ? 'venceu' : 'vence'} ${formatDayMonthShort(v.dueISO)}`;
}

/** "dezembro, vence 6 jan" */
export const invoiceMonthLabel = (v: InvoiceView): string => `${MONTHS_PT[v.refMonth - 1].toLowerCase()}, ${invoiceWhen(v)}`;

/** O valor que interessa em cada situação. */
export const invoiceAmount = (v: InvoiceView): number =>
  (v.phase === 'paid' ? v.totalCents : v.phase === 'upcoming' ? v.projectedCents : v.dueCents);
