// Como cada lançamento do banco aparece no extrato: conta e cartão numa lista só, por dia.
import type { Account, Transaction } from '@/types';
import { addDaysISO, formatDayMonthShort, isoParts, parseISO } from './dates';

/** aparece só uma perna de cada transferência entre contas da casa; "não teve" (zero) mora em Contas fixas */
export function isStatementRow(t: Transaction, cardIds: Set<string>, accountId: string): boolean {
  if (t.amountCents === 0) return false;
  if (t.kind !== 'transfer' || !t.transferCredit) return true;
  if (accountId) return t.accountId === accountId;
  return !t.transferPeerId && !cardIds.has(t.accountId);
}

export type Flow = 'in' | 'out' | 'refund' | 'move';

export function flowOf(t: Transaction, cardIds: Set<string>): Flow {
  if (t.kind === 'transfer') return 'move';
  if (t.kind === 'expense') return 'out';
  return cardIds.has(t.accountId) ? 'refund' : 'in';
}

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** "Hoje", "Ontem, 28 dez", "Sábado, 26 dez", "3 mar 2025" */
export function dayTitle(iso: string, today: string): string {
  if (iso === today) return 'Hoje';
  const short = formatDayMonthShort(iso);
  if (iso === addDaysISO(today, -1)) return `Ontem, ${short}`;
  const { y } = isoParts(iso);
  return y === isoParts(today).y ? `${WEEKDAYS[parseISO(iso).getDay()]}, ${short}` : `${short} ${y}`;
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Busca sem ligar pra acento; número acha valor ("184" ou "184,30"). */
export function matches(query: string, texts: string[], cents: number): boolean {
  const q = plain(query.trim());
  if (!q) return true;
  if (texts.some((t) => plain(t).includes(q))) return true;
  const number = q.replace(/[r$\s.]/g, '');
  return /^\d+(,\d{0,2})?$/.test(number) && (cents / 100).toFixed(2).replace('.', ',').startsWith(number);
}

/** Planilha com o que está na tela. Aspas em tudo, e texto que parece fórmula vira texto. */
export function toCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => `"${(/^[=+@]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return `\ufeff${[header, ...rows].map((r) => r.map(cell).join(';')).join('\n')}`;
}

export const cardIdsOf = (accounts: Pick<Account, 'id' | 'kind'>[]): Set<string> =>
  new Set(accounts.filter((a) => a.kind === 'card').map((a) => a.id));
