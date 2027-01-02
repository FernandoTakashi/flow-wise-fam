// Núcleo de domínio da CaRe Wallet — funções puras de leitura, sem React nem
// Supabase. O FinanceContext e (no futuro) a API/o app mobile consomem daqui.
export type {
  FinanceData, OccurrenceView, InvoiceRow, InvoiceView, InvoicePhase, MemberSpend, MonthSummary, UUID,
} from './types';
export type { ProjectionRow } from './projection';
export type { BudgetRow, BudgetSummary } from './budget';

export {
  accountBalance, cardCommitted, spendingAccounts, cards,
  accountBalanceCents, cashBalanceCents, cardCommittedCents, cardAvailableCents, cardLimitCents,
} from './balances';
export { computeInvoiceView, cardNow } from './invoices';
export { attachBanks, bankKey, accountLabel, BANK_NAME } from './banks';
export type { BankKey } from './banks';
export { aheadEntries, isOnce, recurrenceOccurrences } from './recurrences';
export { givenName, txName } from './names';
export { amountSuggestion, endOfFixo, fixoCandidates, fixoQuestions, openFixosFor } from './fixos';
export type { AmountSuggestion, FixoQuestion } from './fixos';
export { monthSummary } from './summary';
export { available, availableText } from './available';
export type { Available } from './available';
export { cashAhead } from './cashAhead';
export type { CashAhead, CashEvent } from './cashAhead';
export { projection } from './projection';
export { timeline } from './timeline';
export type { TimelineMonth } from './timeline';
export {
  spendByMember, jointSpendCents, unassignedSpendCents,
  whoOf, whoPatch, WHO_JOINT, WHO_NONE,
} from './members';
export type { WhoOf } from './members';
export { totalInvestedCents, investmentTitle, investmentRate } from './investments';
export { isPeriodLocked } from './guards';
export { separateByPlace } from './separate';
export { incomeTx, spendFilter, spendTx } from './spending';
export { allTheirs, otherWho, ownShare, personOfWho, purchaseKey, spreadMarks, theirPart } from './others';
export { countEarlier, heldCents, invoiceShare, othersBalances } from './othersBalance';
export { owedUntil } from './owed';
export type { Owed, OwedPerson } from './owed';
export type { InvoiceShare, OtherBalance, OtherEntry } from './othersBalance';
export { isCancelled, linkRefunds, netOfRefunds } from './refunds';
export {
  categoryHistory, computeBudget, fixedIncomeCents, investedCents, investMoves, EVERYDAY_SHARE, FIXED_SHARE, SAVE_SHARE,
} from './budget';
export { advice, perDayText } from './advice';
export type { Advice, AdviceKind } from './advice';
export { categoriesFor, looseCents, looseSpending, placeKey, topPlaces } from './places';
export type { LooseGroup, PlaceSpend } from './places';
export { groupTx, searchTx } from './search';
export type { TxFound, TxGroup, TxGroupBy, TxQuery } from './search';
export { openDebts } from './charge';
export type { OpenDebt } from './charge';
export { bankProblem } from './bankHealth';
export type { BankProblem, BankRead } from './bankHealth';
