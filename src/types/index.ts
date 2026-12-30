// Domínio do FinanceApp — modelo unificado (transactions).
// Convenções:
//  - Dinheiro sempre em centavos inteiros (`*Cents`). Formatação só na UI.
//  - Datas sempre string ISO 'yyyy-mm-dd' (sem Date no domínio → sem bug de fuso).

export type UUID = string;

export type AccountKind = 'cash' | 'checking' | 'card';
export type TxKind = 'income' | 'expense' | 'transfer';
export type TxStatus = 'pending' | 'cleared';
export type CategoryKind = 'income' | 'expense';
/** Classificação 50/30/20 de uma categoria de despesa pro Orçamento. */
export type BudgetGroup = 'necessidade' | 'desejo';
export type MemberRole = 'owner' | 'member';
export type InvoiceStatus = 'open' | 'closed' | 'paid';
export type TxSource = 'app' | 'telegram' | 'whatsapp' | 'import' | 'auto';

/** Progresso do onboarding guiado — por pessoa, não por carteira. */
export interface OnboardingState {
  wizardDone?: boolean;
  /** uma chave por página com dica de primeira visita já vista, ex.: { dashboard: true } */
  tips?: Record<string, boolean>;
}

export interface Profile {
  id: UUID;
  name: string;
  email?: string | null;
  onboarding?: OnboardingState;
}

export interface Wallet {
  id: UUID;
  name: string;
  baseCurrency: string;
  createdBy?: UUID | null;
}

export interface WalletMember {
  walletId: UUID;
  userId: UUID;
  role: MemberRole;
  profile?: Profile;
}

export interface Account {
  id: UUID;
  walletId: UUID;
  name: string;
  kind: AccountKind;
  openingBalanceCents: number;
  /** só para kind === 'card' */
  closingDay?: number | null;
  dueDay?: number | null;
  creditLimitCents?: number | null;
  archived: boolean;
  /** cartão usado por alguém de fora da carteira: as compras não são nossas */
  otherPersonId?: UUID | null;
  /** o que o banco informa, quando a conta está ligada (Open Finance) */
  bank?: BankLink;
}

export interface BankLink {
  bank: string;               // BankKey (src/core/banks.ts)
  number: string | null;      // 4 últimos dígitos
  ownerId: UUID | null;
  balanceCents: number | null;
  limitCents: number | null;
  availableCents: number | null;
  brand: string | null;
  level: string | null;
  /** desde quando os lançamentos vêm do banco (null = ligada só pra conferir saldo) */
  importFrom: string | null;
  syncedAt: string | null;
}

export interface Category {
  id: UUID;
  walletId: UUID;
  name: string;
  kind: CategoryKind;
  icon?: string | null;
  color?: string | null;
  archived: boolean;
  /** Necessidade/Desejo pro Orçamento — null = ainda não classificada. Categoria
   *  com recorrência fixa ativa vira Necessidade automaticamente (ver src/core/budget.ts),
   *  independente do que estiver salvo aqui. */
  budgetGroup?: BudgetGroup | null;
}

/** Valor mensal destinado a uma categoria no Orçamento — editável, substitui a sugestão automática. */
export interface CategoryBudget {
  id: UUID;
  walletId: UUID;
  categoryId: UUID;
  amountCents: number;
}

export interface Recurrence {
  id: UUID;
  walletId: UUID;
  description: string;
  kind: CategoryKind;
  amountCents: number;
  categoryId?: UUID | null;
  accountId?: UUID | null;
  day: number;
  frequency: 'monthly';
  startDate: string;
  endDate?: string | null;
  active: boolean;
  /** informativo: fixo em débito automático (pagamento ainda é marcado à mão) */
  autopay: boolean;
  /** valor muda mês a mês (luz, água…): pede confirmar o valor na baixa */
  variableAmount: boolean;
  /** ao pagar, divide igualmente entre os membros da carteira */
  shared: boolean;
  /** empréstimo/parcelamento: total de parcelas (null = recorrência sem fim) */
  installmentsTotal?: number | null;
  /** parcelas já pagas antes de cadastrar no app */
  installmentsDone: number;
  /** ícone escolhido (chave de src/lib/icons); null = pelo nome */
  icon?: string | null;
}

export interface CardInvoice {
  id: UUID;
  walletId: UUID;
  accountId: UUID;
  refMonth: number; // 1-12
  refYear: number;
  closingDate: string;
  dueDate: string;
  status: InvoiceStatus;
  paidTransactionId?: UUID | null;
  /** fatura publicada pelo banco: total cobrado; null enquanto está aberta */
  bankTotalCents?: number | null;
  /** quanto já foi pago, segundo o banco (inclui adiantado) */
  bankPaidCents?: number | null;
}

/** Alguém de fora da carteira cujo dinheiro passa por aqui. */
export interface OtherPerson {
  id: UUID;
  walletId: UUID;
  name: string;
  /** a conta com ela começa neste dia; antes, só sai dos nossos números */
  since: string;
  /** o saldo que já existia no começo: positivo = guardado com a gente, negativo = ela devia */
  openingCents: number;
  archived: boolean;
}

export interface TransactionSplit {
  id: UUID;
  transactionId: UUID;
  memberId: UUID;
  shareCents: number;
}

export interface Transaction {
  id: UUID;
  walletId: UUID;
  accountId: UUID;
  kind: TxKind;
  amountCents: number;
  /** data-caixa: quando o dinheiro se move (bate com o banco) */
  date: string;
  /** competência: a que mês o lançamento pertence (1-12). Cartão = mês da fatura. */
  refMonth: number;
  refYear: number;
  status: TxStatus;
  description: string;
  categoryId?: UUID | null;
  /** alguém escolheu a categoria; false = o app decidiu sozinho */
  categoryChosen?: boolean;
  /** quem pagou / recebeu */
  memberId?: UUID | null;
  cardInvoiceId?: UUID | null;
  recurrenceId?: UUID | null;
  /** mês/ano da OCORRÊNCIA da recorrência (1-12). Âncora estável — não muda
   *  com o dia da baixa nem com a competência da fatura. Só em txs de recorrência. */
  occMonth?: number | null;
  occYear?: number | null;
  installmentGroup?: UUID | null;
  installmentNo?: number | null;
  installmentOf?: number | null;
  transferPeerId?: UUID | null;
  /** só relevante p/ kind='transfer': true = perna de destino (credita o saldo), false = origem (debita). */
  transferCredit?: boolean;
  /** aplicação/resgate no extrato do banco: conta como guardado no mês */
  investMove?: boolean;
  /** Orçamento 50/30/20: sobrescreve o grupo da categoria só pra este lançamento. null = usa o padrão da categoria. */
  budgetGroup?: BudgetGroup | null;
  /** no que veio do banco: o nome que a pessoa deu, no lugar do que o banco escreve */
  note?: string | null;
  /** gasto feito em conjunto pelos membros — marcador para o resumo, não divide contas */
  shared: boolean;
  createdBy?: UUID | null;
  /** origem do lançamento: app, bot (telegram/whatsapp), importação, débito automático */
  source: TxSource;
  /** a pessoa já disse que não é a conta fixa sugerida */
  fixoDismissed?: boolean;
  /** de outra pessoa (fora da carteira) */
  otherPersonId?: UUID | null;
  /** quanto é dela; vazio = tudo, 0 = é nosso mesmo no cartão de outra pessoa */
  otherCents?: number | null;
  /** devolução no cartão: a compra que ela devolve (calculado ao carregar) */
  refundOf?: UUID | null;
  /** compra: quanto já foi devolvido (calculado ao carregar) */
  refundedCents?: number;
  splits: TransactionSplit[];
}

export interface Investment {
  id: UUID;
  walletId: UUID;
  /** quem conectou o banco */
  memberId?: UUID | null;
  name: string;
  issuer?: string | null;
  /** saldo atual informado pelo banco */
  balanceCents: number;
  /** null = o banco não informou */
  appliedCents: number | null;
  /** ex.: 100 com rateType 'CDI' = 100% do CDI */
  rate?: number | null;
  rateType?: string | null;
  /** % ao ano */
  fixedAnnualRate?: number | null;
  purchaseDate?: string | null;
  dueDate?: string | null;
  refreshedAt: string;
}

export interface PeriodLock {
  walletId: UUID;
  refMonth: number; // 1-12
  refYear: number;
  lockedBy?: UUID | null;
  lockedAt: string;
}

export interface MonthlyFilter {
  month: number; // 0-11
  year: number;
}


