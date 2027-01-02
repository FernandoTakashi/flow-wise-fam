// O que a API usa do núcleo. As funções da Vercel não enxergam `src/` nem o atalho `@/`,
// então isto vira um arquivo só em api/_lib/core.generated.js (`npm run build:core`).
export { accountLabel, BANK_NAME, bankKey } from './banks';
export { bankProblem } from './bankHealth';
export { accountBalanceCents, cards, spendingAccounts } from './balances';
export { advice } from './advice';
export { available, availableText } from './available';
export { cashAhead } from './cashAhead';
export { openDebts } from './charge';
export { categoriesFor, looseCents, looseSpending } from './places';
export { computeBudget } from './budget';
export { computeInvoiceView } from './invoices';
export { othersBalances } from './othersBalance';
export { allTheirs, purchaseKey } from './others';
export { projection } from './projection';
export { groupTx, searchTx } from './search';
export { isCancelled } from './refunds';
export { monthSummary } from './summary';
export { aheadEntries, isOnce, recurrenceOccurrences } from './recurrences';
export { txName } from './names';
export { separable, separateByPlace } from './separate';
export { toFinanceData } from '@/lib/walletRows';
