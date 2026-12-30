// Tipos do núcleo compartilhado, só com o que a API lê (fonte: src/core).
type Kind = 'income' | 'expense';

export interface SnapshotRows {
  members: unknown[]; accounts: unknown[]; categories: unknown[]; categoryBudgets: unknown[]; recurrences: unknown[];
  invoices: unknown[]; transactions: unknown[]; investments: unknown[]; bankAccounts?: unknown[]; otherPeople?: unknown[];
  settings?: { save_goal_cents?: number | null } | null;
  periodLocks: unknown[];
}
export interface CoreAccount { id: string; name: string; kind: 'cash' | 'checking' | 'card'; archived: boolean }
export interface CoreCategory { id: string; name: string; kind: Kind; archived: boolean }
export interface CoreTransaction {
  id: string; accountId: string; kind: Kind | 'transfer'; amountCents: number; date: string; refMonth: number; refYear: number;
  status: 'pending' | 'cleared'; description: string;
}
export interface FinanceData {
  accounts: CoreAccount[]; categories: CoreCategory[]; transactions: CoreTransaction[]; today: string;
}
export interface OccurrenceView {
  recurrence: { id: string; description: string; kind: Kind; day: number };
  status: 'none' | 'pending' | 'paid'; amountCents: number; installmentNo: number | null; installmentsTotal: number | null;
}
export interface InvoiceView { status: 'open' | 'closed' | 'paid'; dueCents: number; totalCents: number; dueISO: string }
export interface BudgetSummary {
  incomeCents: number; fixedBaseCents: number; billsCents: number; fixedCapCents: number; everydayCents: number; everydayCapCents: number; roomCents: number;
  saveTargetCents: number; investedThisMonthCents: number; leftCents: number;
  rows: { categoryId: string | null; name: string; spentCents: number }[];
}
export interface Advice { key: string; kind: string; title: string; text: string }
export interface LooseGroup { key: string; name: string; txs: CoreTransaction[]; ids: string[]; cents: number; guess: string | null }

/** saldo com cada pessoa de fora: positivo = guardado com a gente, negativo = ela deve */
export function othersBalances(d: FinanceData): { person: { id: string; name: string }; cents: number }[];
export function purchaseKey(t: { description: string; installmentNo?: number | null; installmentOf?: number | null; refMonth: number; refYear: number }): string | null;

export function toFinanceData(rows: SnapshotRows, today: string): FinanceData;
export function computeBudget(d: FinanceData, month: number, year: number): BudgetSummary;
export function advice(d: FinanceData, budget?: BudgetSummary): Advice[];
export interface Available { cents: number; by: 'cash' | 'plan'; cashCents: number | null; planCents: number | null; tightISO: string | null; backISO: string | null }
export function available(d: FinanceData, month: number, year: number, budget?: BudgetSummary): Available | null;
export function availableText(a: Available, today: string, future?: boolean): { ok: boolean; title: string; text: string };
export function looseCents(list: LooseGroup[]): number;
export function looseSpending(d: FinanceData, month: number, year: number): LooseGroup[];
export function categoriesFor(d: FinanceData, guess: string | null): CoreCategory[];
export function recurrenceOccurrences(d: FinanceData, month: number, year: number): OccurrenceView[];
export function computeInvoiceView(d: FinanceData, cardId: string, month: number, year: number): InvoiceView;
export function monthSummary(d: FinanceData, month: number, year: number): {
  incomeRealizedCents: number; expenseRealizedCents: number; pendingIncomeCents: number; pendingExpenseCents: number;
};
export function cashAhead(d: FinanceData): { freeCents: number; next: { dateISO: string } | null };
export function accountBalanceCents(d: FinanceData, accountId: string): number;
export function spendingAccounts(d: FinanceData): CoreAccount[];
export function cards(d: FinanceData): CoreAccount[];
export function accountLabel(a: CoreAccount): string;
