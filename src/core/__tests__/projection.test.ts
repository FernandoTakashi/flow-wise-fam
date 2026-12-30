import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Recurrence, Transaction } from '@/types';
import { projection, type FinanceData } from '@/core';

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
  investments: [], members: [], periodLocks: [], today: '2026-06-20', ...o,
});

describe('projection', () => {
  it('só entra o que já se sabe: gasto dos meses passados não vira previsão', () => {
    const d = base({ invoices: [inv({})], transactions: [
      tx({ amountCents: 30000 }), tx({ amountCents: 12000, accountId: 'c' }),
      tx({ amountCents: 7000, date: '2026-07-10', refMonth: 7, cardInvoiceId: 'i', installmentNo: 3, installmentOf: 3 }),
    ] });
    expect(projection(d, 2).map((r) => r.expenseCents)).toEqual([0, 7000, 0]);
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
