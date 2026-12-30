import { isoParts } from '@/lib/dates';
import { projection } from './projection';
import { monthSummary } from './summary';
import type { FinanceData } from './types';

export interface TimelineMonth {
  /** 0-11 */
  month: number;
  year: number;
  when: 'past' | 'now' | 'future';
  inCents: number;
  outCents: number;
  /** só no futuro: quanto fica nas contas no fim do mês com o que já se sabe */
  cashEndCents: number | null;
}

/** Primeiro mês com o extrato das contas: antes dele só há pedaços de fatura. */
function firstMonth(d: FinanceData): { month: number; year: number } | null {
  const cardIds = new Set(d.accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  let best = Infinity; let any = Infinity;
  for (const t of d.transactions) {
    const key = t.refYear * 12 + t.refMonth - 1;
    if (key < any) any = key;
    if (key < best && !cardIds.has(t.accountId)) best = key;
  }
  const key = best < Infinity ? best : any;
  return key < Infinity ? { month: key % 12, year: Math.floor(key / 12) } : null;
}

/**
 * Todos os meses numa fita só: os que passaram com o que aconteceu, o atual já com o que
 * falta, e os próximos `horizon` só com as faturas, parcelas e fixos que já se conhecem.
 */
export function timeline(d: FinanceData, horizon: number): TimelineMonth[] {
  const { y, m } = isoParts(d.today);
  const now = y * 12 + m;
  const first = firstMonth(d);
  const out: TimelineMonth[] = [];
  for (let key = Math.min(now, first ? first.year * 12 + first.month : now); key <= now; key += 1) {
    const month = key % 12; const year = Math.floor(key / 12);
    const s = monthSummary(d, month, year);
    const current = key === now;
    out.push({
      month, year, when: current ? 'now' : 'past', cashEndCents: null,
      inCents: s.incomeRealizedCents + (current ? s.pendingIncomeCents : 0),
      // a fatura de um mês que passou pode vencer no começo deste: conta mesmo antes de paga
      outCents: s.expenseRealizedCents + (current ? s.pendingExpenseCents : s.cardOpenCents),
    });
  }
  for (const r of projection(d, horizon).slice(1)) {
    out.push({ month: r.month, year: r.year, when: 'future', inCents: r.incomeCents, outCents: r.expenseCents, cashEndCents: r.cashCents });
  }
  return out;
}
