// Orçamento 50/30/20 adaptado à realidade da carteira:
//  - Necessidade = o que realmente é (fixos + variáveis essenciais) — não
//    limitado a 50%, porque fixo é fixo.
//  - Poupança = meta protegida de 20% da renda FIXA. Nunca encolhe.
//  - Desejo = o que sobra depois de cobrir Necessidade e proteger a
//    Poupança. É a variável de ajuste: aperta (ou zera) quando Necessidade
//    passa de 50%, em vez de tirar da meta de Poupança.
import { recurrenceOccurrences } from './recurrences';
import { spendFilter } from './spending';
import type { Transaction } from '@/types';
import type { FinanceData, UUID } from './types';

const AVG_MONTHS = 3;
const POUPANCA_BPS = 2000; // 20%

export type EffectiveBudgetGroup = 'necessidade' | 'desejo' | null;

export interface CategoryBudgetRow {
  categoryId: UUID;
  name: string;
  group: EffectiveBudgetGroup;
  /** tem recorrência fixa de saída ativa vinculada — grupo forçado p/ necessidade */
  fixed: boolean;
  /** valor destinado: o que o usuário salvou, ou a sugestão se nunca ajustou */
  budgetCents: number;
  /** média do gasto real nos últimos 3 meses — só uma sugestão de partida */
  suggestedCents: number;
  /** lançado nessa categoria no mês corrente (ref_month/ref_year) */
  spentCents: number;
}

export interface BudgetSummary {
  fixedIncomeCents: number;
  necessidadeBudgetCents: number;
  necessidadeSpentCents: number;
  desejoBudgetCents: number;
  desejoSpentCents: number;
  /** quanto sobraria pro Desejo depois de Necessidade + meta de Poupança (nunca negativo) */
  desejoTargetCents: number;
  /** true quando Necessidade + Poupança(20%) já passa da renda fixa — Desejo foi zerado/apertado */
  desejoSqueezed: boolean;
  poupancaTargetCents: number;
  /** aplicado menos resgatado no mês, pelo extrato (negativo = saiu mais do que entrou) */
  investedThisMonthCents: number;
  /** categorias de despesa sem grupo definido e sem recorrência (precisam de classificação manual) */
  unclassifiedCount: number;
  categories: CategoryBudgetRow[];
}

/** Soma das recorrências de entrada ativas no mês — a renda fixa, sem média de variável. */
export function fixedIncomeCents(d: FinanceData, month: number, year: number): number {
  return recurrenceOccurrences(d, month, year)
    .filter((o) => o.recurrence.kind === 'income')
    .reduce((s, o) => s + o.estimatedCents, 0);
}

/** Aplicações e resgates do mês no extrato dos bancos, do mais recente pro mais antigo. */
export function investMoves(d: Pick<FinanceData, 'transactions'>, month: number, year: number): Transaction[] {
  return d.transactions
    .filter((t) => t.investMove && t.status === 'cleared' && t.refMonth === month + 1 && t.refYear === year)
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** O que conta como "guardado" no mês: aplicado menos resgatado. */
export function investedCents(d: FinanceData, month: number, year: number): number {
  return investMoves(d, month, year).reduce((s, t) => s + (t.transferCredit ? -t.amountCents : t.amountCents), 0);
}

/** Soma das recorrências de saída ativas vinculadas à categoria — o valor contratado, não uma média de histórico. */
function fixedCategoryCents(d: FinanceData, categoryId: UUID, month: number, year: number): number {
  return recurrenceOccurrences(d, month, year)
    .filter((o) => o.recurrence.kind === 'expense' && o.recurrence.categoryId === categoryId)
    .reduce((s, o) => s + o.estimatedCents, 0);
}

function hasActiveExpenseRecurrence(d: FinanceData, categoryId: UUID, month: number, year: number): boolean {
  return recurrenceOccurrences(d, month, year)
    .some((o) => o.recurrence.kind === 'expense' && o.recurrence.categoryId === categoryId);
}

/**
 * Média dos últimos 3 meses pra categorias sem recorrência. Divide sempre por
 * AVG_MONTHS (não só pelos meses com lançamento) — um gasto esporádico/anual
 * (ex.: seguro, IPVA) vira uma provisão mensal realista, em vez do valor
 * cheio do único mês em que aconteceu.
 */
function avgSpentCents(d: FinanceData, categoryId: UUID, month: number, year: number): number {
  const counts = spendFilter(d.accounts);
  let sum = 0;
  for (let k = 1; k <= AVG_MONTHS; k += 1) {
    const dt = new Date(year, month - k, 1);
    sum += d.transactions
      .filter((t) => counts(t) && t.categoryId === categoryId
        && t.refMonth === dt.getMonth() + 1 && t.refYear === dt.getFullYear())
      .reduce((s, t) => s + t.amountCents, 0);
  }
  return Math.round(sum / AVG_MONTHS);
}

function spentThisMonth(d: FinanceData, categoryId: UUID, month: number, year: number): number {
  return d.transactions
    .filter((t) => t.kind === 'expense' && t.categoryId === categoryId && t.refMonth === month + 1 && t.refYear === year)
    .reduce((s, t) => s + t.amountCents, 0);
}

export function computeBudget(d: FinanceData, month: number, year: number): BudgetSummary {
  const income = fixedIncomeCents(d, month, year);
  const poupancaTargetCents = Math.round(income * (POUPANCA_BPS / 10000));
  const invested = investedCents(d, month, year);

  const expenseCategories = d.categories.filter((c) => c.kind === 'expense' && !c.archived);
  const budgetByCategory = new Map(d.categoryBudgets.map((b) => [b.categoryId, b.amountCents]));

  let unclassifiedCount = 0;
  const categoryGroup = new Map<UUID, EffectiveBudgetGroup>();
  const categories: CategoryBudgetRow[] = expenseCategories.map((c) => {
    const fixed = hasActiveExpenseRecurrence(d, c.id, month, year);
    const group: EffectiveBudgetGroup = fixed ? 'necessidade' : (c.budgetGroup ?? null);
    categoryGroup.set(c.id, group);
    if (!fixed && group == null) unclassifiedCount += 1;
    const suggestedCents = fixed ? fixedCategoryCents(d, c.id, month, year) : avgSpentCents(d, c.id, month, year);
    const budgetCents = budgetByCategory.get(c.id) ?? suggestedCents;
    return {
      categoryId: c.id, name: c.name, group, fixed, budgetCents, suggestedCents,
      spentCents: spentThisMonth(d, c.id, month, year),
    };
  });

  const necessidadeBudgetCents = categories.filter((c) => c.group === 'necessidade').reduce((s, c) => s + c.budgetCents, 0);
  const desejoBudgetCents = categories.filter((c) => c.group === 'desejo').reduce((s, c) => s + c.budgetCents, 0);

  // gasto real por grupo: respeita a exceção por lançamento (transaction.budgetGroup) —
  // o mesmo "Transporte" pode contar como necessidade numa corrida e desejo noutra.
  // Sem override, cai no padrão da categoria.
  let necessidadeSpentCents = 0;
  let desejoSpentCents = 0;
  for (const t of d.transactions) {
    if (t.kind !== 'expense' || !t.categoryId || t.refMonth !== month + 1 || t.refYear !== year) continue;
    const effectiveGroup = t.budgetGroup ?? categoryGroup.get(t.categoryId) ?? null;
    if (effectiveGroup === 'necessidade') necessidadeSpentCents += t.amountCents;
    else if (effectiveGroup === 'desejo') desejoSpentCents += t.amountCents;
  }

  const desejoRaw = income - necessidadeBudgetCents - poupancaTargetCents;

  return {
    fixedIncomeCents: income,
    necessidadeBudgetCents,
    necessidadeSpentCents,
    desejoBudgetCents,
    desejoSpentCents,
    desejoTargetCents: Math.max(0, desejoRaw),
    desejoSqueezed: desejoRaw < 0,
    poupancaTargetCents,
    investedThisMonthCents: invested,
    unclassifiedCount,
    categories,
  };
}
