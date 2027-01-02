// Tipos do núcleo compartilhado, só com o que a API lê (fonte: src/core).
type Kind = 'income' | 'expense';

export interface SnapshotRows {
  members: unknown[]; accounts: unknown[]; categories: unknown[]; categoryBudgets: unknown[]; recurrences: unknown[];
  invoices: unknown[]; transactions: unknown[]; investments: unknown[]; bankAccounts?: unknown[]; otherPeople?: unknown[];
  settings?: { save_goal_cents?: number | null } | null;
  periodLocks: unknown[];
}
export interface CoreAccount {
  id: string; name: string; kind: 'cash' | 'checking' | 'card'; archived: boolean;
  bank?: { ownerId: string | null; syncedAt: string | null };
}
export interface CoreCategory { id: string; name: string; kind: Kind; archived: boolean }
export interface CoreTransaction {
  id: string; accountId: string; kind: Kind | 'transfer'; amountCents: number; date: string; refMonth: number; refYear: number;
  status: 'pending' | 'cleared'; description: string; note?: string | null; source: string; categoryId?: string | null; installmentNo?: number | null; installmentOf?: number | null;
}
export interface FinanceData {
  accounts: CoreAccount[]; categories: CoreCategory[]; transactions: CoreTransaction[]; today: string;
  members: { userId: string; profile?: { name: string } }[];
}
export interface CoreRecurrence {
  id: string; description: string; kind: Kind; day: number; amountCents: number; accountId?: string | null; startDate: string; endDate?: string | null; installmentsTotal?: number | null;
}
export interface OccurrenceView {
  recurrence: CoreRecurrence;
  status: 'none' | 'pending' | 'paid'; amountCents: number; installmentNo: number | null; installmentsTotal: number | null;
}
export interface InvoiceView { status: 'open' | 'closed' | 'paid'; dueCents: number; totalCents: number; dueISO: string; refMonth: number; refYear: number }
export interface BudgetSummary {
  incomeCents: number; fixedBaseCents: number; billsCents: number; fixedCapCents: number; everydayCents: number; everydayCapCents: number; roomCents: number;
  saveTargetCents: number; investedThisMonthCents: number; leftCents: number;
  rows: { categoryId: string | null; name: string; spentCents: number }[];
}
export interface Advice { key: string; kind: string; title: string; text: string }
export interface LooseGroup { key: string; name: string; txs: CoreTransaction[]; ids: string[]; cents: number; guess: string | null }

/** saldo com cada pessoa de fora: positivo = guardado com a gente, negativo = ela deve */
export interface OtherBalance {
  person: { id: string; name: string }; cents: number;
  entries: { dateISO: string; cents: number; view?: InvoiceView; tx?: CoreTransaction }[];
}
export function othersBalances(d: FinanceData): OtherBalance[];
/** o que falta a pessoa pagar, do mais antigo pro mais novo; soma o que ela deve */
export function openDebts(b: OtherBalance): { entry: OtherBalance['entries'][number]; leftCents: number }[];

export interface TxQuery {
  kind: Kind; fromMonth?: string | null; toMonth?: string | null; fromDate?: string | null; toDate?: string | null;
  texts?: string[]; categoryId?: string | null; accountId?: string | null; who?: string | null;
}
export interface TxFound { cents: number; count: number; txs: CoreTransaction[]; all: CoreTransaction[]; othersCents: number }
export type TxGroupBy = 'month' | 'category' | 'place' | 'account' | 'who';
export interface TxGroup { key: string; name: string; cents: number; count: number }
export function searchTx(d: FinanceData, q: TxQuery): TxFound;
export function groupTx(d: FinanceData, list: CoreTransaction[], by: TxGroupBy): TxGroup[];
export function isCancelled(t: CoreTransaction): boolean;
/** o lançamento é inteiro de outra pessoa, pela marca dele ou pela do cartão */
export function allTheirs(accounts: { id: string; otherPersonId?: string | null }[]):
  (t: { accountId: string; kind: string; amountCents: number; otherPersonId?: string | null; otherCents?: number | null }) => boolean;
/** o nome que a pessoa deu, senão o do banco legível */
interface SeparableEntry {
  id: string; description: string; source: 'import' | 'manual'; categoryId?: string; categoryChosen?: boolean; recurrenceId?: string;
}
export function separable<T extends SeparableEntry>(entries: T[], generalId: string): T[];
export function separateByPlace(entries: SeparableEntry[], generalId: string, specificIds: string[]): Map<string, string>;
export function txName(t: { description: string; note?: string | null; source: string }): string;
/** gasto lançado antes do banco: acontece uma vez só */
export function isOnce(r: { startDate: string; endDate?: string | null; installmentsTotal?: number | null }): boolean;
export function aheadEntries(d: FinanceData): CoreRecurrence[];

export interface BankProblem { kind: 'reading' | 'unfinished' | 'waiting' | 'expired' | 'expiring' | 'unknown' | 'stale'; text: string }
export function bankProblem(c: { status: string | null; consentExpiresAt: string | null; lastSyncedAt: string | null }, nowMs: number): BankProblem | null;
/** mês corrente + `horizon`; month 0-11 */
export function projection(d: FinanceData, horizon: number): { month: number; year: number; incomeCents: number; expenseCents: number; cashCents: number }[];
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
export const BANK_NAME: Record<string, string>;
export function bankKey(a: CoreAccount): string;
