// Orçamento 50/30/20 sem classificar nada: conta fixa é o que está em Contas fixas, o resto
// é dia a dia. Contas fixas até metade das entradas fixas; do que entrou no mês, dia a dia até 30%
// e 20% pra guardar. Cada
// categoria mostra o gasto real, sem média; limite só existe se a pessoa quiser pôr um.
import { computeInvoiceView } from './invoices';
import { isOnce, recurrenceOccurrences } from './recurrences';
import { theirPart } from './others';
import { incomeTx, spendTx } from './spending';
import type { Transaction } from '@/types';
import type { FinanceData, UUID } from './types';

/** teto das contas fixas (sobre as entradas fixas), teto do dia a dia e o que guardar (sobre tudo que entrou) */
export const FIXED_SHARE = 0.5;
export const EVERYDAY_SHARE = 0.3;
export const SAVE_SHARE = 0.2;

export interface BudgetRow {
  /** null = gasto sem categoria */
  categoryId: UUID | null;
  name: string;
  spentCents: number;
  /** quanto do gasto é conta fixa */
  fixedCents: number;
  /** só quando a pessoa pôs um limite */
  limitCents: number | null;
  /** quanto passou do limite (0 = não passou ou não há limite) */
  overCents: number;
}

export interface BudgetSummary {
  /** entradas fixas do mês mais o que entrou além delas */
  incomeCents: number;
  /** entradas fixas: só elas pagam conta fixa. Sem nenhuma cadastrada, vale o que entrou */
  fixedBaseCents: number;
  billsCents: number;
  /** teto das contas fixas: metade das entradas fixas */
  fixedCapCents: number;
  /** teto do dia a dia: 30% da renda */
  everydayCapCents: number;
  saveTargetCents: number;
  suggestedSaveCents: number;
  /** o que cabe no dia a dia: o teto, ou menos se as fixas e o que guardar já tomaram a renda */
  roomCents: number;
  /** gasto do mês fora das contas fixas */
  everydayCents: number;
  /** parte do dia a dia que está na fatura sem o banco dizer o que é */
  undetailedCents: number;
  /** parte do dia a dia que a pessoa lançou antes e o banco ainda não registrou */
  aheadCents: number;
  /** negativo = passou */
  leftCents: number;
  /** aplicado menos resgatado no mês, pelo extrato (negativo = saiu mais do que entrou) */
  investedThisMonthCents: number;
  rows: BudgetRow[];
}

const inMonth = (month: number, year: number) => (t: Transaction): boolean => t.refMonth === month + 1 && t.refYear === year;
const sum = (list: Transaction[]): number => list.reduce((s, t) => s + t.amountCents, 0);

/** Soma das entradas fixas do mês: o que veio ou, se ainda não veio, o previsto. */
export function fixedIncomeCents(d: FinanceData, month: number, year: number): number {
  return recurrenceOccurrences(d, month, year)
    .filter((o) => o.recurrence.kind === 'income')
    .reduce((s, o) => s + o.amountCents, 0);
}

/** Aplicações e resgates do mês no extrato dos bancos, do mais recente pro mais antigo. */
export function investMoves(d: Pick<FinanceData, 'transactions'>, month: number, year: number): Transaction[] {
  return d.transactions
    .filter((t) => t.investMove && t.status === 'cleared' && inMonth(month, year)(t))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** O que conta como "guardado" no mês: aplicado menos resgatado. */
export function investedCents(d: FinanceData, month: number, year: number): number {
  return investMoves(d, month, year).reduce((s, t) => s + (t.transferCredit ? -t.amountCents : t.amountCents), 0);
}

/** Gasto de uma categoria em cada um dos últimos `count` meses, terminando no pedido. */
export function categoryHistory(
  d: Pick<FinanceData, 'transactions' | 'accounts'>, categoryId: UUID | null, month: number, year: number, count: number,
): { month: number; year: number; cents: number }[] {
  const spend = spendTx(d.transactions, d.accounts).filter((t) => (t.categoryId ?? null) === categoryId);
  return Array.from({ length: count }, (_, i) => {
    const dt = new Date(year, month - count + 1 + i, 1);
    const at = { month: dt.getMonth(), year: dt.getFullYear() };
    return { ...at, cents: Math.max(0, sum(spend.filter(inMonth(at.month, at.year)))) };
  });
}

/** É conta fixa se a conta valia no mês que o lançamento paga; de conta que acabou, é gasto comum. */
export function fixedFilter(d: FinanceData): (t: Transaction) => boolean {
  const byMonth = new Map<string, Set<UUID>>();
  const once = new Set(d.recurrences.filter(isOnce).map((r) => r.id));
  return (t) => {
    if (once.has(t.recurrenceId ?? '')) return false;
    if (!t.recurrenceId || !t.occMonth || !t.occYear) return false;
    const key = `${t.occYear}-${t.occMonth}`;
    let ids = byMonth.get(key);
    if (!ids) byMonth.set(key, ids = new Set(recurrenceOccurrences(d, t.occMonth - 1, t.occYear).flatMap((o) => o.txId ?? [])));
    return ids.has(t.id);
  };
}

export function computeBudget(d: FinanceData, month: number, year: number): BudgetSummary {
  const now = inMonth(month, year);
  const spend = spendTx(d.transactions, d.accounts);
  const spent = spend.filter(now);

  // cada lançamento conta uma vez, no mês dele; da previsão só entra o que ainda não virou lançamento
  const received = incomeTx(d.transactions, d.accounts);
  const part = theirPart(d.accounts);
  const real = new Set([...spend, ...received, ...d.transactions.filter(part)].map((t) => t.id));
  const expected = (kind: 'income' | 'expense', once = false) => recurrenceOccurrences(d, month, year)
    .filter((o) => o.recurrence.kind === kind && isOnce(o.recurrence) === once && !(kind === 'expense' && o.onCard) && !(o.txId && real.has(o.txId))).reduce((s, o) => s + o.amountCents, 0);
  const isFixed = fixedFilter(d);

  const income = expected('income') + sum(received.filter(now));
  const fixedBase = fixedIncomeCents(d, month, year) || income;
  const invoices = d.accounts.filter((a) => a.kind === 'card' && !a.archived && !a.otherPersonId).map((card) => computeInvoiceView(d, card.id, month, year));
  // conta fixa no cartão ainda por vir conta no mês da fatura em que vai cair, não no do vencimento
  // o que foi lançado antes do banco é gasto comum
  const once = new Set(d.recurrences.filter(isOnce).map((r) => `proj:${r.id}`));
  const aheadOnCard = invoices.reduce((s, v) => s + v.rows.reduce((t, r) => t + (once.has(r.key) ? r.amountCents : 0), 0), 0);
  const ahead = expected('expense', true) + aheadOnCard;
  const billsOnCard = invoices.reduce((s, v) => s + v.projectedCents - v.postedCents, 0) - aheadOnCard;
  const bills = expected('expense') + billsOnCard + sum(spent.filter(isFixed));
  const suggestedSave = Math.round(income * SAVE_SHARE);
  const saveTarget = d.saveGoalCents ?? suggestedSave;

  // a fatura vale o que o banco cobra: as parcelas que ele não detalhou também saem do bolso
  // menos as que são de outra pessoa: a próxima parcela segue a marca da última
  const theirsOf = new Map<string, number>(d.transactions.flatMap((t) => { const theirs = part(t); return theirs ? [[`parc:${t.id}`, theirs.cents] as const] : []; }));
  const undetailed = invoices.reduce((s, v) => (
    s + Math.max(0, v.totalCents - v.rows.reduce((t, r) => t + (r.projected ? theirsOf.get(r.key) ?? 0 : r.amountCents), 0))), 0);
  const everyday = sum(spent.filter((t) => !isFixed(t))) + undetailed + ahead;

  const limits = new Map(d.categoryBudgets.map((b) => [b.categoryId, b.amountCents]));
  const row = (categoryId: UUID | null, name: string): BudgetRow => {
    const mine = spent.filter((t) => (t.categoryId ?? null) === categoryId);
    const spentCents = Math.max(0, sum(mine));
    const limitCents = (categoryId && limits.get(categoryId)) || null;
    return {
      categoryId, name, spentCents, limitCents,
      fixedCents: Math.min(spentCents, Math.max(0, sum(mine.filter(isFixed)))),
      overCents: limitCents != null ? Math.max(0, spentCents - limitCents) : 0,
    };
  };
  const used = new Set(spent.map((t) => t.categoryId ?? null));
  const rows = [
    ...d.categories.filter((c) => c.kind === 'expense' && (used.has(c.id) || (!c.archived && limits.get(c.id)))).map((c) => row(c.id, c.name)),
    ...(used.has(null) ? [row(null, 'Sem categoria')] : []),
  ].filter((r) => r.spentCents > 0 || r.limitCents != null).sort((a, b) => b.spentCents - a.spentCents);

  const everydayCap = Math.round(income * EVERYDAY_SHARE);
  const room = Math.max(0, Math.min(everydayCap, income - bills - saveTarget));
  return {
    incomeCents: income, fixedBaseCents: fixedBase, billsCents: bills,
    fixedCapCents: Math.round(fixedBase * FIXED_SHARE), everydayCapCents: everydayCap,
    saveTargetCents: saveTarget, suggestedSaveCents: suggestedSave,
    roomCents: room, everydayCents: everyday, undetailedCents: undetailed, aheadCents: ahead, leftCents: room - everyday,
    investedThisMonthCents: investedCents(d, month, year), rows,
  };
}
