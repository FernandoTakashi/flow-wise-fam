// Núcleo de domínio da CaRe Wallet — funções puras de leitura, sem React nem
// Supabase. O FinanceContext e (no futuro) a API/o app mobile consomem daqui.
export type {
  FinanceData, OccurrenceView, InvoiceRow, InvoiceView, MemberSpend, MonthSummary, UUID,
} from './types';
export type { EverydaySpend, ProjectionRow } from './projection';
export type { BudgetSummary, CategoryBudgetRow, EffectiveBudgetGroup } from './budget';

export {
  accountBalance, cardCommitted, spendingAccounts, cards,
  accountBalanceCents, cashBalanceCents, cardCommittedCents, cardAvailableCents,
} from './balances';
export { projectedCardFixos, computeInvoiceView } from './invoices';
export { recurrenceOccurrences } from './recurrences';
export { monthSummary } from './summary';
export { everydaySpend, projection } from './projection';
export {
  spendByMember, jointSpendCents, unassignedSpendCents, memberBalances, settlements,
  whoOf, whoPatch, WHO_JOINT, WHO_NONE,
} from './members';
export { totalInvestedCents, investmentMonthlyYieldCents } from './investments';
export { isPeriodLocked, wouldOverdraw, wouldExceedLimit } from './guards';
export { monthTxByDate, monthTxByRef, monthTxForList, listMonthOf } from './transactions';
export { spendFilter, cumulativeSpend } from './spending';
export { computeBudget, fixedIncomeCents, investedCents } from './budget';
