import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Transaction } from '@/types';
import { timeline, type FinanceData } from '@/core';

const acc = (o: Partial<Account>) => ({ id: 'c', kind: 'checking', name: 'Conta', openingBalanceCents: 0, archived: false, ...o }) as Account;
const tx = (o: Partial<Transaction>) => ({
  id: Math.random().toString(36), accountId: 'c', kind: 'expense', amountCents: 0, status: 'cleared', source: 'import', description: '',
  splits: [], date: '2026-05-10', refMonth: 5, refYear: 2026, ...o,
}) as Transaction;
const inv = (o: Partial<CardInvoice>) => ({ id: 'i', accountId: 'card', refMonth: 5, refYear: 2026, closingDate: '2026-05-28', dueDate: '2026-06-05', status: 'open', ...o }) as CardInvoice;
const base = (transactions: Transaction[], invoices: CardInvoice[] = []): FinanceData => ({
  transactions, accounts: [acc({}), acc({ id: 'card', kind: 'card', closingDay: 28, dueDay: 5 })],
  categories: [], categoryBudgets: [], recurrences: [], invoices, investments: [], members: [], periodLocks: [], today: '2026-06-02',
});

describe('timeline', () => {
  it('começa no primeiro mês com movimento de conta; compra antiga de cartão não puxa a fita', () => {
    const months = timeline(base([tx({ accountId: 'card', refMonth: 1 }), tx({ refMonth: 4, amountCents: 100 }), tx({ amountCents: 200 })]), 1);
    expect(months.map((m) => [m.month, m.when])).toEqual([[3, 'past'], [4, 'past'], [5, 'now'], [6, 'future']]);
    expect(months.map((m) => m.outCents).slice(0, 2)).toEqual([100, 200]);
  });

  it('mês que passou conta a fatura mesmo antes de paga', () => {
    const months = timeline(base([
      tx({ kind: 'income', amountCents: 50000 }), tx({ amountCents: 10000 }),
      tx({ accountId: 'card', amountCents: 7000, cardInvoiceId: 'i' }),
    ], [inv({})]), 0);
    expect(months[0]).toMatchObject({ month: 4, inCents: 50000, outCents: 17000, cashEndCents: null });
  });

  it('vira o ano sem pular mês, e o futuro diz quanto deve sobrar em conta', () => {
    const months = timeline({ ...base([tx({ refMonth: 11, date: '2026-11-10', kind: 'income', amountCents: 1000 })]), today: '2026-12-30' }, 2);
    expect(months.map((m) => `${m.month}/${m.year}`)).toEqual(['10/2026', '11/2026', '0/2027', '1/2027']);
    expect(months[3].cashEndCents).toBe(1000);
  });

  it('carteira vazia mostra só o mês atual', () => {
    expect(timeline(base([]), 0)).toHaveLength(1);
  });
});
