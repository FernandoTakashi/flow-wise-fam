// O que a API usa do núcleo. As funções da Vercel não enxergam `src/` nem o atalho `@/`,
// então isto vira um arquivo só em api/_lib/core.generated.js (`npm run build:core`).
export { accountLabel } from './banks';
export { accountBalanceCents, cards, spendingAccounts } from './balances';
export { advice } from './advice';
export { available, availableText } from './available';
export { cashAhead } from './cashAhead';
export { categoriesFor, looseCents, looseSpending } from './places';
export { computeBudget } from './budget';
export { computeInvoiceView } from './invoices';
export { othersBalances } from './othersBalance';
export { purchaseKey } from './others';
export { monthSummary } from './summary';
export { recurrenceOccurrences } from './recurrences';
export { toFinanceData } from '@/lib/walletRows';
