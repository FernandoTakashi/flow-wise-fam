import type { OccurrenceView } from '@/core';
import { daysBetween, formatDayMonthShort, relativeDay } from '@/lib/dates';

/** Como a conta fixa é paga ou recebida: "débito automático em Itaú", "cobrado no cartão Nubank". */
export function fixoHow(o: OccurrenceView, accountName: (id: string) => string): string {
  const { recurrence: r } = o;
  const where = r.accountId ? accountName(r.accountId) : '';
  if (r.kind === 'income') return where ? `cai em ${where}` : 'entrada';
  if (o.onCard) return `no cartão ${where}`;
  if (r.autopay) return `débito automático${where ? ` em ${where}` : ''}`;
  if (!where) return o.status === 'paid' ? 'paga por você' : 'você paga';
  return `pelo ${where}`;
}

const FAR_DAYS = 45;
/** "amanhã", "em 5 dias", "há 3 dias"; longe demais, só a data */
export const fixoWhen = (dueISO: string, today: string): string =>
  (Math.abs(daysBetween(today, dueISO)) > FAR_DAYS ? formatDayMonthShort(dueISO) : relativeDay(dueISO, today));
