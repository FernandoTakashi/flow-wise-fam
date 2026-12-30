// Retrato imutável da carteira + tipos de leitura. Sem React, sem Supabase —
// entrada de todos os seletores puros de `src/core`.
import type {
  Account, CardInvoice, Category, CategoryBudget, Investment, PeriodLock, Recurrence,
  OtherPerson, Transaction, WalletMember, UUID, InvoiceStatus,
} from '@/types';

export type { UUID };

/** Tudo que os seletores precisam para calcular. */
export interface FinanceData {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  categoryBudgets: CategoryBudget[];
  recurrences: Recurrence[];
  invoices: CardInvoice[];
  investments: Investment[];
  members: WalletMember[];
  periodLocks: PeriodLock[];
  /** gente de fora cujo dinheiro passa pela carteira */
  otherPeople?: OtherPerson[];
  /** quanto guardar por mês; vazio = sugestão pela renda */
  saveGoalCents?: number | null;
  /** data-corrente (America/Sao_Paulo), yyyy-mm-dd */
  today: string;
}

export interface OccurrenceView {
  recurrence: Recurrence;
  dueDateISO: string;
  txId: UUID | null;
  status: 'none' | 'pending' | 'paid';
  amountCents: number;
  estimatedCents: number;
  onCard: boolean;
  /** empréstimo/parcelamento: nº desta parcela e total (null se recorrência sem fim) */
  installmentNo: number | null;
  installmentsTotal: number | null;
}

export interface InvoiceRow {
  key: string;
  description: string;
  /** o que mostrar: o nome dado pela pessoa ou o do banco, legível */
  name: string;
  dateISO: string;
  amountCents: number;
  type: 'variavel' | 'fixo' | 'previsto';
  installmentNo?: number | null;
  installmentOf?: number | null;
  projected: boolean;
}

export interface InvoiceView {
  invoice: CardInvoice | null;
  status: InvoiceStatus;
  postedCents: number;      // o que já está lançado na fatura
  /** já no limite usado do cartão, mas o banco ainda não listou (está dentro de posted) */
  undetailedCents: number;
  projectedCents: number;   // posted + fixos e parcelas de cartão ainda não lançados
  rows: InvoiceRow[];
  refMonth: number;         // 1-12
  refYear: number;
  closingISO: string;
  dueISO: string;
  /** situação de hoje: a próxima ainda não abriu, a vencida passou do vencimento sem pagar */
  phase: InvoicePhase;
  /** valor da fatura: o cobrado pelo banco quando ela já fechou, senão a soma das compras */
  totalCents: number;
  paidCents: number;
  /** o que falta pagar */
  dueCents: number;
}

export type InvoicePhase = 'upcoming' | 'open' | 'closed' | 'late' | 'paid';

export interface MemberSpend { memberId: UUID; totalCents: number }

export interface MonthSummary {
  incomeRealizedCents: number;
  expenseRealizedCents: number;
  pendingIncomeCents: number;
  pendingExpenseCents: number;
  cardBillCents: number;
  cardOpenCents: number;
  cashBalanceCents: number;
  /** fatura de outra pessoa que ainda sai da nossa conta (não é gasto nosso) */
  othersPendingCents: number;
}
