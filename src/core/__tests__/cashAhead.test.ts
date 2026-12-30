import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Recurrence, Transaction } from '@/types';
import { cashAhead, computeInvoiceView, projection, type FinanceData } from '@/core';
import { invoiceDates, resolveInvoiceRef } from '@/lib/dates';

const conta = { id: 'c', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 670000, archived: false } as Account;
const cartao = { id: 'k', walletId: 'w', name: 'Cartão', kind: 'card', openingBalanceCents: 0, closingDay: 3, dueDay: 10, archived: false } as Account;
const fatura = { id: 'f', walletId: 'w', accountId: 'k', refMonth: 12, refYear: 2026, closingDate: '2027-01-03', dueDate: '2027-01-10', status: 'open' } as CardInvoice;
const compra = { id: 't', walletId: 'w', accountId: 'k', kind: 'expense', amountCents: 900000, date: '2026-12-20', refMonth: 12, refYear: 2026, status: 'cleared', description: '', cardInvoiceId: 'f', source: 'import', splits: [] } as unknown as Transaction;
const fixo = (id: string, kind: 'income' | 'expense', day: number, amountCents: number, startDate = '2027-01-01'): Recurrence => ({
  id, walletId: 'w', description: id, kind, amountCents, accountId: 'c', day, frequency: 'monthly', startDate, active: true,
  autopay: false, variableAmount: false, shared: false, installmentsDone: 0,
});
const base = (o: Partial<FinanceData> = {}): FinanceData => ({
  transactions: [compra], accounts: [conta, cartao], categories: [], categoryBudgets: [], invoices: [fatura], investments: [], members: [],
  periodLocks: [], settings: null, today: '2026-12-29',
  recurrences: [fixo('Salário', 'income', 15, 360000), fixo('Salário 2', 'income', 28, 560000), fixo('Aluguel', 'expense', 5, 85000)], ...o,
});

describe('mês da fatura', () => {
  it('vence até o dia 14: é do mês anterior, feche antes ou depois da virada', () => {
    expect(resolveInvoiceRef('2026-12-20', 3, 10)).toEqual({ refMonth: 12, refYear: 2026 });
    expect(resolveInvoiceRef('2027-01-03', 3, 10)).toEqual({ refMonth: 12, refYear: 2026 });
    expect(resolveInvoiceRef('2026-12-20', 29, 6)).toEqual({ refMonth: 12, refYear: 2026 });
    expect(invoiceDates(12, 2026, 3, 10)).toEqual({ closingDate: '2027-01-03', dueDate: '2027-01-10' });
    expect(invoiceDates(12, 2026, 29, 6)).toEqual({ closingDate: '2026-12-29', dueDate: '2027-01-06' });
  });

  it('vence depois: é do mês em que vence', () => {
    expect(resolveInvoiceRef('2026-12-05', 13, 20)).toEqual({ refMonth: 12, refYear: 2026 });
    expect(invoiceDates(12, 2026, 28, 20)).toEqual({ closingDate: '2026-11-28', dueDate: '2026-12-20' });
  });

  it('fixo no cartão cai na fatura que está aberta na data dele', () => {
    const d = base({ recurrences: [{ ...fixo('Academia', 'expense', 2, 12000), accountId: 'k' }] });
    expect(computeInvoiceView(d, 'k', 11, 2026).projectedCents).toBe(912000);
  });
});

describe('cashAhead', () => {
  it('para no ponto mais apertado, antes da entrada que alivia', () => {
    const r = cashAhead(base());
    expect(r.freeCents).toBe(670000 - 85000 - 900000);
    expect(r.events.map((e) => e.label)).toEqual(['Aluguel', 'Fatura Cartão']);
    expect(r.next).toMatchObject({ label: 'Salário', dateISO: '2027-01-15' });
  });

  it('sobrando dinheiro, o livre é o que resta depois das contas', () => {
    expect(cashAhead(base({ accounts: [{ ...conta, openingBalanceCents: 1200000 }, cartao] })).freeCents).toBe(215000);
  });

  it('entrada muito atrasada não conta; conta atrasada conta', () => {
    const d = base({ transactions: [], recurrences: [fixo('Venda', 'income', 5, 35000, '2026-12-01'), fixo('Luz', 'expense', 15, 24000, '2026-12-01')], today: '2026-12-29' });
    const r = cashAhead(d);
    expect(r.events[0]).toMatchObject({ label: 'Luz', dateISO: '2026-12-15', late: true });
    expect(r.events.some((e) => e.dateISO === '2026-12-05')).toBe(false);
  });

  it('débito agendado pelo banco entra na conta; o que já é de um fixo, não de novo', () => {
    const agendado = { ...compra, id: 'a', accountId: 'c', cardInvoiceId: null, amountCents: 17000, date: '2027-01-11', refMonth: 1, refYear: 2027, status: 'pending' } as unknown as Transaction;
    expect(cashAhead(base({ transactions: [agendado], recurrences: [] })).freeCents).toBe(670000 - 17000);
    const claro = { ...agendado, recurrenceId: 'Claro', occMonth: 1, occYear: 2027 } as Transaction;
    expect(cashAhead(base({ transactions: [claro], recurrences: [fixo('Claro', 'expense', 10, 26000)] })).freeCents).toBe(670000 - 17000);
  });

  it('sem conta nenhuma pela frente, tudo é livre', () => {
    expect(cashAhead(base({ transactions: [], recurrences: [] }))).toMatchObject({ freeCents: 670000, events: [], next: null });
  });

  it('a projeção desconta a fatura do mês passado que ainda vai vencer', () => {
    const [jan] = projection(base({ today: '2027-01-02', recurrences: [] }), 0);
    // o gasto do dia a dia entra à parte; aqui basta ver que a fatura não sumiu
    expect(jan.expenseCents).toBeGreaterThanOrEqual(900000);
  });
});
