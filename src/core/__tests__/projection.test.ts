import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Recurrence, Transaction } from '@/types';
import { everydaySpend, projection, type FinanceData } from '@/core';

const acc = (o: Partial<Account>): Account => ({
  id: 'c', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0,
  closingDay: null, dueDay: null, creditLimitCents: null, archived: false, ...o,
});
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'card', kind: 'expense',
  amountCents: 0, date: '2026-05-10', refMonth: 5, refYear: 2026, status: 'cleared', description: '',
  categoryId: null, memberId: null, cardInvoiceId: null, recurrenceId: null, occMonth: null, occYear: null,
  installmentGroup: null, installmentNo: null, installmentOf: null, transferPeerId: null, note: null,
  shared: false, createdBy: null, source: 'import', splits: [], ...o,
});
const rec = (o: Partial<Recurrence>): Recurrence => ({
  id: 'r', walletId: 'w', description: 'Fixo', kind: 'expense', amountCents: 0,
  categoryId: null, accountId: 'c', day: 10, frequency: 'monthly', startDate: '2026-01-01', endDate: null,
  active: true, autopay: false, variableAmount: false, shared: false,
  installmentsTotal: null, installmentsDone: 0, ...o,
});
const inv = (o: Partial<CardInvoice>): CardInvoice => ({
  id: 'i', walletId: 'w', accountId: 'card', refMonth: 7, refYear: 2026,
  closingDate: '2026-07-28', dueDate: '2026-08-05', status: 'open', paidTransactionId: null, ...o,
});
const base = (o: Partial<FinanceData> = {}): FinanceData => ({
  transactions: [], accounts: [acc({}), acc({ id: 'card', kind: 'card', closingDay: 28, dueDay: 5 })],
  categories: [], categoryBudgets: [], recurrences: [], invoices: [],
  investments: [], members: [], periodLocks: [], settings: null, today: '2026-06-20', ...o,
});

describe('everydaySpend', () => {
  it('soma compra à vista e abate estorno; ignora fixo, parcela e pagamento de fatura', () => {
    const d = base({ transactions: [
      tx({ amountCents: 50000 }),
      tx({ amountCents: 5000, kind: 'income' }),
      tx({ amountCents: 70000, recurrenceId: 'r' }),
      tx({ amountCents: 80000, installmentNo: 1, installmentOf: 3 }),
      tx({ amountCents: 900000, kind: 'transfer', transferCredit: true }),
      tx({ amountCents: 12000, accountId: 'c' }),
    ] });
    expect(everydaySpend(d)).toEqual({ cardCents: 45000, accountCents: 12000, months: 1 });
  });
  it('média só dos meses completos com movimento; o mês corrente fica fora', () => {
    const d = base({ transactions: [
      tx({ amountCents: 30000 }), tx({ amountCents: 10000, date: '2026-04-02' }),
      tx({ amountCents: 99999, date: '2026-06-05' }), tx({ amountCents: 99999, date: '2026-02-05' }),
    ] });
    expect(everydaySpend(d)).toMatchObject({ cardCents: 20000, months: 2 });
  });
  it('sem histórico, zero', () => {
    expect(everydaySpend(base())).toEqual({ cardCents: 0, accountCents: 0, months: 0 });
  });
});

describe('projection', () => {
  it('mês atual conta só os dias que faltam; os seguintes, a média inteira', () => {
    const rows = projection(base({ transactions: [tx({ amountCents: 30000 })] }), 2);
    // 20/06 → faltam 10 de 30 dias
    expect(rows.map((r) => r.expenseCents)).toEqual([10000, 30000, 30000]);
    expect(rows.map((r) => r.cashCents)).toEqual([-10000, -40000, -70000]);
  });
  it('parcela já lançada na fatura soma com a média', () => {
    const d = base({ invoices: [inv({})], transactions: [
      tx({ amountCents: 30000 }),
      tx({ amountCents: 7000, date: '2026-07-10', refMonth: 7, cardInvoiceId: 'i', installmentNo: 2, installmentOf: 3 }),
    ] });
    expect(projection(d, 2).map((r) => r.expenseCents)).toEqual([10000, 37000, 30000]);
  });
  it('empréstimo some depois da última parcela', () => {
    const d = base({ recurrences: [rec({ amountCents: 10000, startDate: '2026-07-01', installmentsTotal: 2 })] });
    expect(projection(d, 4).map((r) => r.expenseCents)).toEqual([0, 10000, 10000, 0, 0]);
  });
  it('fixo encerrado não entra mais', () => {
    const d = base({ recurrences: [rec({ amountCents: 10000, endDate: '2026-07-31' })] });
    expect(projection(d, 2).map((r) => r.expenseCents)).toEqual([10000, 10000, 0]);
  });
});
