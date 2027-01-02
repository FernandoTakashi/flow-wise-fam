// Contas fixas: que valor esperar e qual lançamento do banco pode ser cada uma.
import { addDaysISO, dayOfMonthISO, daysBetween, isoParts } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import type { Recurrence, Transaction } from '@/types';
import { allTheirs, ownOfEntry } from './others';
import { isOnce, recurrenceOccurrences } from './recurrences';
import type { FinanceData, OccurrenceView } from './types';

export interface AmountSuggestion { cents: number; months: number }

const LAST_MONTHS = 3;
/** diferença que não vale incomodar */
const MIN_CHANGE = 0.03;

const linkedTo = (d: FinanceData, recurrenceId: string): Transaction[] =>
  d.transactions.filter((t) => t.recurrenceId === recurrenceId && t.amountCents > 0)
    .map((t) => ({ ...t, amountCents: ownOfEntry(t) })).filter((t) => t.amountCents > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

/** O valor do meio dos últimos meses, quando já não é o previsto. Um mês fora da curva não muda a conta. */
export function amountSuggestion(d: FinanceData, rec: Recurrence): AmountSuggestion | null {
  const last = linkedTo(d, rec.id).filter((t) => t.source === 'import').slice(0, LAST_MONTHS).map((t) => t.amountCents).sort((a, b) => a - b);
  if (last.length === 0 || rec.installmentsTotal || isOnce(rec)) return null;
  const cents = last.length % 2 ? last[(last.length - 1) / 2] : Math.round((last[last.length / 2 - 1] + last[last.length / 2]) / 2);
  return Math.abs(cents - rec.amountCents) > rec.amountCents * MIN_CHANGE ? { cents, months: last.length } : null;
}

const WINDOW_DAYS = 20;
const payee = (t: Transaction): string => merchantName(t.description).trim().toLowerCase();

/** gasto lançado antes do banco: quanto antes do dia dito ele ainda pode ter caído */
const ONCE_EARLY_DAYS = 2;

/** Lançamentos do banco que podem ser esta conta fixa, do mais provável pro menos. */
export function fixoCandidates(d: FinanceData, occ: OccurrenceView): Transaction[] {
  const { recurrence: rec, dueDateISO } = occ;
  const known = new Set(linkedTo(d, rec.id).filter((t) => t.source === 'import').map(payee));
  // conta paga no cartão só pode estar no cartão, e a da conta corrente, fora dele
  const cardIds = new Set(d.accounts.filter((a) => a.kind === 'card').map((a) => a.id));
  // gasto lançado antes do banco: a pessoa disse a conta e o dia, compra velha não é ele
  const once = isOnce(rec);
  const near = (t: Transaction) => !once || (t.accountId === rec.accountId && daysBetween(rec.startDate, t.date) >= -ONCE_EARLY_DAYS);
  // compra que é toda de outra pessoa não paga conta nossa, mesmo com o valor igual
  const theirs = allTheirs(d.accounts);
  const score = (t: Transaction) => (known.has(payee(t)) ? 0 : 2) + (ownOfEntry(t) === rec.amountCents ? 0 : 1);
  const gap = (t: Transaction) => Math.abs(ownOfEntry(t) - rec.amountCents);
  return d.transactions
    .filter((t) => t.source === 'import' && t.kind === rec.kind && !t.recurrenceId && cardIds.has(t.accountId) === occ.onCard && ownOfEntry(t) > 0 && !theirs(t) && near(t) && t.date <= addDaysISO(d.today, WINDOW_DAYS)
      && Math.abs(daysBetween(t.date, dueDateISO)) <= WINDOW_DAYS && (known.has(payee(t)) || gap(t) <= rec.amountCents / 2))
    .sort((a, b) => score(a) - score(b) || gap(a) - gap(b));
}

/**
 * A conta acabou: a partir de que mês ela some e até que dia vale. Nunca apaga mês passado
 * nem mês já pago. `from` = o mês que a pessoa está vendo.
 */
export function endOfFixo(
  d: Pick<FinanceData, 'transactions' | 'today'>, recurrenceId: string, from?: { month: number; year: number },
): { month: number; year: number; endDate: string } {
  const { y, m } = isoParts(d.today);
  const paid = d.transactions
    .filter((t) => t.recurrenceId === recurrenceId && t.status === 'cleared' && t.amountCents > 0 && t.occMonth && t.occYear)
    .map((t) => t.occYear! * 12 + t.occMonth!); // occMonth é 1-12: já aponta pro mês seguinte
  const gone = Math.max(y * 12 + m, from ? from.year * 12 + from.month : 0, ...paid);
  const [year, month] = [Math.floor(gone / 12), gone % 12];
  return { month, year, endDate: dayOfMonthISO(year, month - 1, 31) };
}

export interface FixoQuestion { tx: Transaction; occ: OccurrenceView; month: number; year: number }

/**
 * "Este Pix é o aluguel?": lançamento recente pra quem já recebeu esta conta fixa, ou no valor
 * exato dela. Não liga sozinho porque a mesma pessoa pode receber por outro motivo.
 */
export function fixoQuestions(d: FinanceData): FixoQuestion[] {
  const [y, m] = d.today.split('-').map(Number);
  const since = addDaysISO(d.today, -WINDOW_DAYS);
  const used = new Set<string>();
  return [-1, 0].flatMap((o) => {
    const ref = new Date(y, m - 1 + o, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();
    return recurrenceOccurrences(d, month, year).filter((occ) => occ.status === 'none').flatMap((occ) => {
      const past = new Set(linkedTo(d, occ.recurrence.id).filter((t) => t.source === 'import').map(payee));
      const tx = fixoCandidates(d, occ).find((t) => !used.has(t.id) && !t.fixoDismissed && t.date >= since && t.date <= d.today
        && (past.has(payee(t)) || ownOfEntry(t) === occ.recurrence.amountCents));
      if (!tx) return [];
      used.add(tx.id);
      return [{ tx, occ, month, year }];
    });
  });
}

/** Empréstimo dá pra adiantar: a próxima parcela em aberto, por mais longe que vença. */
function nextParcels(d: FinanceData, t: Transaction): { occ: OccurrenceView; month: number; year: number }[] {
  const [y, m] = t.date.split('-').map(Number);
  return d.recurrences.filter((r) => r.active && r.kind === t.kind && r.installmentsTotal).flatMap((r) => {
    for (let o = -1; o <= r.installmentsTotal!; o += 1) {
      const ref = new Date(y, m - 1 + o, 1);
      const month = ref.getMonth(); const year = ref.getFullYear();
      const occ = recurrenceOccurrences({ ...d, recurrences: [r] }, month, year).find((x) => x.status === 'none');
      if (occ) return [{ occ, month, year }];
    }
    return [];
  });
}

/** Contas fixas em aberto que este lançamento pode ser, a de vencimento mais perto primeiro. */
export function openFixosFor(d: FinanceData, t: Transaction): { occ: OccurrenceView; month: number; year: number }[] {
  const [y, m] = t.date.split('-').map(Number);
  const near = [-1, 0, 1].flatMap((o) => {
    const ref = new Date(y, m - 1 + o, 1);
    const month = ref.getMonth(); const year = ref.getFullYear();
    return recurrenceOccurrences(d, month, year)
      .filter((occ) => occ.recurrence.kind === t.kind && (occ.status === 'none' || (occ.status === 'paid' && occ.amountCents === 0)))
      .map((occ) => ({ occ, month, year }));
  }).filter((x) => Math.abs(daysBetween(t.date, x.occ.dueDateISO)) <= WINDOW_DAYS + 10)
    .sort((a, b) => Math.abs(daysBetween(t.date, a.occ.dueDateISO)) - Math.abs(daysBetween(t.date, b.occ.dueDateISO)));
  return [...near, ...nextParcels(d, t).filter((x) => !near.some((n) => n.occ.recurrence.id === x.occ.recurrence.id))];
}
