// Linhas do banco → domínio, num lugar só: a tela e o Telegram leem a carteira do mesmo jeito.
import { attachBanks } from '@/core/banks';
import { spreadMarks } from '@/core/others';
import { isOnce } from '@/core/recurrences';
import { linkRefunds } from '@/core/refunds';
import type { FinanceData } from '@/core/types';
import type {
  Account, CardInvoice, Category, CategoryBudget, Investment, OtherPerson, PeriodLock, Profile, Recurrence, Transaction, Wallet, WalletMember,
} from '@/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
export const mapProfile = (r: any): Profile => ({
  id: r.id, name: r.name ?? '', email: r.email, onboarding: r.onboarding ?? {},
});
export const mapWallet = (r: any): Wallet => ({ id: r.id, name: r.name, baseCurrency: r.base_currency, createdBy: r.created_by });
export const mapMember = (r: any): WalletMember => ({
  walletId: r.wallet_id, userId: r.user_id, role: r.role,
  profile: r.profiles ? mapProfile(r.profiles) : undefined,
});
export const mapAccount = (r: any): Account => ({
  id: r.id, walletId: r.wallet_id, name: r.name, kind: r.kind,
  openingBalanceCents: Number(r.opening_balance_cents ?? 0),
  closingDay: r.closing_day, dueDay: r.due_day,
  creditLimitCents: r.credit_limit_cents == null ? null : Number(r.credit_limit_cents),
  archived: !!r.archived, otherPersonId: r.other_person_id ?? null,
});
export const mapOtherPerson = (r: any): OtherPerson => ({
  id: r.id, walletId: r.wallet_id, name: r.name, since: r.since, openingCents: Number(r.opening_cents ?? 0), archived: !!r.archived,
});
const cents = (v: any): number | null => (v == null ? null : Number(v));
export const mapBankRow = (r: any) => ({
  connectionId: r.connection_id as string, accountId: (r.account_id ?? null) as string | null, bankName: (r.name ?? '') as string,
  number: r.number ?? null, ownerId: r.bank_connections?.created_by ?? null,
  balanceCents: cents(r.balance_cents), limitCents: cents(r.credit_limit_cents), availableCents: cents(r.available_cents),
  brand: r.card_brand ?? null, level: r.card_level ?? null, importFrom: r.import_from ?? null,
  syncedAt: r.bank_connections?.last_synced_at ?? null,
});
export const mapCategory = (r: any): Category => ({
  id: r.id, walletId: r.wallet_id, name: r.name, kind: r.kind, icon: r.icon, color: r.color, archived: !!r.archived,
  budgetGroup: r.budget_group ?? null,
});
export const mapCategoryBudget = (r: any): CategoryBudget => ({
  id: r.id, walletId: r.wallet_id, categoryId: r.category_id, amountCents: Number(r.amount_cents),
});
export const mapRecurrence = (r: any): Recurrence => ({
  id: r.id, walletId: r.wallet_id, description: r.description, kind: r.kind,
  amountCents: Number(r.amount_cents), categoryId: r.category_id, accountId: r.account_id,
  day: r.day, frequency: r.frequency, startDate: r.start_date, endDate: r.end_date, active: !!r.active,
  autopay: !!r.autopay, variableAmount: !!r.variable_amount, shared: !!r.shared,
  installmentsTotal: r.installments_total == null ? null : Number(r.installments_total),
  installmentsDone: Number(r.installments_done ?? 0), icon: r.icon ?? null,
});
export const mapInvoice = (r: any): CardInvoice => ({
  id: r.id, walletId: r.wallet_id, accountId: r.account_id, refMonth: r.ref_month, refYear: r.ref_year,
  closingDate: r.closing_date, dueDate: r.due_date, status: r.status, paidTransactionId: r.paid_transaction_id,
  bankTotalCents: r.bank_total_cents == null ? null : Number(r.bank_total_cents),
  bankPaidCents: r.bank_paid_cents == null ? null : Number(r.bank_paid_cents),
});
export const mapTransaction = (r: any): Transaction => ({
  id: r.id, walletId: r.wallet_id, accountId: r.account_id, kind: r.kind,
  amountCents: Number(r.amount_cents), date: r.date, refMonth: r.ref_month, refYear: r.ref_year,
  status: r.status, description: r.description ?? '',
  categoryId: r.category_id, memberId: r.member_id, cardInvoiceId: r.card_invoice_id, recurrenceId: r.recurrence_id,
  occMonth: r.occ_month ?? null, occYear: r.occ_year ?? null,
  installmentGroup: r.installment_group, installmentNo: r.installment_no, installmentOf: r.installment_of,
  transferPeerId: r.transfer_peer_id, transferCredit: !!r.transfer_credit, investMove: !!r.invest_move, budgetGroup: r.budget_group ?? null,
  fixoDismissed: !!r.recurrence_unlinked_at, categoryChosen: !!r.category_user_at,
  otherPersonId: r.other_person_id ?? null, otherCents: r.other_cents == null ? null : Number(r.other_cents),
  note: r.note, shared: !!r.shared, createdBy: r.created_by, source: r.source ?? 'app',
  splits: (r.transaction_splits ?? []).map((s: any) => ({
    id: s.id, transactionId: s.transaction_id, memberId: s.member_id, shareCents: Number(s.share_cents),
  })),
});
export const mapInvestment = (r: any): Investment => ({
  id: r.id, walletId: r.wallet_id, memberId: r.bank_connections?.created_by ?? null, name: r.name, issuer: r.issuer,
  balanceCents: Number(r.balance_cents), appliedCents: r.applied_cents == null ? null : Number(r.applied_cents),
  rate: r.rate == null ? null : Number(r.rate), rateType: r.rate_type,
  fixedAnnualRate: r.fixed_annual_rate == null ? null : Number(r.fixed_annual_rate),
  purchaseDate: r.purchase_date, dueDate: r.due_date, refreshedAt: r.refreshed_at,
});
export const mapLock = (r: any): PeriodLock => ({
  walletId: r.wallet_id, refMonth: r.ref_month, refYear: r.ref_year, lockedBy: r.locked_by, lockedAt: r.locked_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** O que a API devolve de uma carteira (GET /api/v1/snapshot). */
export interface SnapshotRows {
  members: unknown[]; accounts: unknown[]; categories: unknown[]; categoryBudgets: unknown[]; recurrences: unknown[];
  invoices: unknown[]; transactions: unknown[]; investments: unknown[];
  /** ausente quando a API publicada ainda é a versão anterior */
  bankAccounts?: unknown[];
  otherPeople?: unknown[];
  settings?: { save_goal_cents?: number | null } | null;
  periodLocks: unknown[]; locksError?: string;
}

/** O que foi lançado antes do banco guarda o nome que a pessoa deu. */
function nameFromAhead(transactions: Transaction[], recurrences: Recurrence[]): Transaction[] {
  const names = new Map(recurrences.filter(isOnce).map((r) => [r.id, r.description]));
  return names.size === 0 ? transactions : transactions.map((t) => (t.note || !names.has(t.recurrenceId ?? '') ? t : { ...t, note: names.get(t.recurrenceId!) }));
}

/** Retrato pronto pros seletores de `src/core`. */
export function toFinanceData(rows: SnapshotRows, today: string): FinanceData {
  const accounts = attachBanks(rows.accounts.map(mapAccount), (rows.bankAccounts ?? []).map(mapBankRow));
  const recurrences = rows.recurrences.map(mapRecurrence);
  return {
    members: rows.members.map(mapMember),
    accounts,
    categories: rows.categories.map(mapCategory),
    categoryBudgets: rows.categoryBudgets.map(mapCategoryBudget),
    recurrences,
    invoices: rows.invoices.map(mapInvoice),
    transactions: linkRefunds(spreadMarks(nameFromAhead(rows.transactions.map(mapTransaction), recurrences)), accounts),
    otherPeople: (rows.otherPeople ?? []).map(mapOtherPerson),
    investments: rows.investments.map(mapInvestment),
    periodLocks: rows.periodLocks.map(mapLock),
    saveGoalCents: rows.settings?.save_goal_cents ?? null,
    today,
  };
}
