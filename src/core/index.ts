// Núcleo de domínio da CaRe Wallet — funções puras de leitura, sem React nem
// Supabase. O FinanceContext e (no futuro) a API/o app mobile consomem daqui.
export type {
  FinanceData, OccurrenceView, InvoiceRow, InvoiceView, InvoicePhase, CardNow, MemberSpend, MonthSummary, UUID,
} from './types';
export type { EverydaySpend, ProjectionRow } from './projection';
export type { BudgetSummary, CategoryBudgetRow, EffectiveBudgetGroup } from './budget';

export {
  accountBalance, cardCommitted, spendingAccounts, cards,
  accountBalanceCents, cashBalanceCents, cardCommittedCents, cardAvailableCents, cardLimitCents,
} from './balances';
export { projectedCardFixos, computeInvoiceView, cardNow } from './invoices';
export { attachBanks, bankFromText, bankKey, accountLabel, BANK_NAME } from './banks';
export type { BankKey } from './banks';
export { recurrenceOccurrences } from './recurrences';
export { monthSummary } from './summary';
export { cashAhead, invoiceLeftCents } from './cashAhead';
export type { CashAhead, CashEvent } from './cashAhead';
export { everydaySpend, projection } from './projection';
export {
  spendByMember, jointSpendCents, unassignedSpendCents,
  whoOf, whoPatch, WHO_JOINT, WHO_NONE,
} from './members';
export { totalInvestedCents, investmentTitle, investmentRate } from './investments';
export { isPeriodLocked } from './guards';
export { monthTxByDate, monthTxByRef, monthTxForList, listMonthOf } from './transactions';
export { spendFilter, spendTx, incomeFilter, cumulativeSpend } from './spending';
export { computeBudget, fixedIncomeCents, investedCents, investMoves } from './budget';
