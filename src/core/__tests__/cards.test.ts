import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Transaction } from '@/types';
import type { FinanceData } from '@/core';
import {
  accountLabel, attachBanks, cardAvailableCents, cardCommittedCents, cardLimitCents, cardNow, computeInvoiceView, monthSummary,
} from '@/core';

const acc = (o: Partial<Account>): Account => ({
  id: 'k', walletId: 'w', name: 'gold', kind: 'card', openingBalanceCents: 0, closingDay: 3, dueDay: 10, archived: false, ...o,
});
const inv = (id: string, refMonth: number, refYear: number, o: Partial<CardInvoice>): CardInvoice => ({
  id, walletId: 'w', accountId: 'k', refMonth, refYear, closingDate: '', dueDate: '', status: 'open', ...o,
});
const buy = (cardInvoiceId: string, amountCents: number, refMonth: number, refYear: number): Transaction => ({
  id: `${cardInvoiceId}${amountCents}`, walletId: 'w', accountId: 'k', kind: 'expense', amountCents, date: '2026-12-20', refMonth, refYear,
  status: 'cleared', description: '', cardInvoiceId, source: 'import', splits: [],
} as unknown as Transaction);
const dez = inv('dez', 11, 2026, { closingDate: '2026-12-03', dueDate: '2026-12-10', status: 'paid', bankTotalCents: 15000, bankPaidCents: 15000 });
const jan = inv('jan', 12, 2026, { closingDate: '2027-01-03', dueDate: '2027-01-10', bankPaidCents: 0 });
const base = (o: Partial<FinanceData>): FinanceData => ({
  transactions: [buy('dez', 15000, 11, 2026), buy('jan', 9000, 12, 2026)], accounts: [acc({})], categories: [], categoryBudgets: [],
  recurrences: [], invoices: [dez, jan], investments: [], members: [], periodLocks: [], today: '2026-12-29', ...o,
});

describe('fatura de hoje', () => {
  it('mostra a do mês atual, não a do mês anterior que já foi paga', () => {
    expect(cardNow(base({}), 'k')).toMatchObject({ phase: 'open', totalCents: 9000, dueISO: '2027-01-10' });
    expect(computeInvoiceView(base({}), 'k', 10, 2026).phase).toBe('paid');
  });

  it('fechada sem pagar vem na frente; passou do vencimento, está vencida', () => {
    const closed = { ...dez, status: 'closed' as const, bankPaidCents: 5000 };
    expect(cardNow(base({ invoices: [closed, jan], today: '2026-12-05' }), 'k')).toMatchObject({ phase: 'closed', dueCents: 10000 });
    expect(cardNow(base({ invoices: [closed, jan], today: '2026-12-11' }), 'k').phase).toBe('late');
  });

  it('fecha pela data mesmo antes de o banco publicar, e a seguinte ainda não abriu', () => {
    const d = base({ invoices: [{ ...dez, status: 'open' }, jan], today: '2026-12-03' });
    expect(computeInvoiceView(d, 'k', 10, 2026).phase).toBe('open');
    expect(computeInvoiceView(d, 'k', 11, 2026).phase).toBe('upcoming');
    expect(computeInvoiceView({ ...d, today: '2026-12-04' }, 'k', 10, 2026).phase).toBe('closed');
  });

  it('a do mês atual continua aparecendo depois de paga; no mês seguinte vem a nova', () => {
    const invoices = [dez, { ...jan, status: 'paid' as const, bankTotalCents: 9000, bankPaidCents: 9000 }];
    expect(cardNow(base({ invoices }), 'k')).toMatchObject({ phase: 'paid', refMonth: 12 });
    expect(cardNow(base({ invoices, today: '2027-01-04' }), 'k')).toMatchObject({ refMonth: 1, refYear: 2027 });
  });

  it('virou o mês e a anterior ainda não foi paga: ela fica na frente', () => {
    expect(cardNow(base({ today: '2027-01-02' }), 'k')).toMatchObject({ phase: 'open', refMonth: 12, dueCents: 9000 });
    expect(cardNow(base({ today: '2027-01-05' }), 'k')).toMatchObject({ phase: 'closed', refMonth: 12, dueCents: 9000 });
  });

  it('banco fechou (e já foi paga) antes da data prevista: mostra a nova, não a paga', () => {
    const d = base({ today: '2026-12-02' });
    expect(cardNow(d, 'k')).toMatchObject({ phase: 'open', totalCents: 9000, dueISO: '2027-01-10' });
  });

  it('cartão sem nenhuma compra tem fatura aberta zerada', () => {
    expect(cardNow(base({ invoices: [], transactions: [] }), 'k')).toMatchObject({ phase: 'open', totalCents: 0, dueISO: '2027-01-10' });
  });

  it('fixo que não caiu na fatura já fechada não soma nela; na aberta soma', () => {
    const fixo = { id: 'r', walletId: 'w', accountId: 'k', kind: 'expense', active: true, amountCents: 700, day: 1, startDate: '2026-11-01', endDate: null, description: '' } as unknown as FinanceData['recurrences'][number];
    const d = base({ recurrences: [fixo] });
    const paga = computeInvoiceView(d, 'k', 10, 2026);
    expect(paga.projectedCents).toBe(paga.postedCents);
    expect(computeInvoiceView(d, 'k', 11, 2026).projectedCents).toBe(9700);
    expect(monthSummary(d, 10, 2026).pendingExpenseCents).toBe(0);
  });

  it('pagamento adiantado sai do que falta pagar no mês e conta como gasto feito', () => {
    const s = monthSummary(base({ invoices: [dez, { ...jan, bankPaidCents: 4000 }] }), 11, 2026);
    expect(s).toMatchObject({ cardBillCents: 9000, cardOpenCents: 5000, expenseRealizedCents: 4000 });
  });
});

describe('dados do banco no cartão', () => {
  const row = (accountId: string | null, bankName: string, o = {}) => ({
    connectionId: 'c', accountId, bankName, number: '1234', ownerId: 'u', balanceCents: 0, limitCents: null, availableCents: null,
    brand: null, level: null, importFrom: null, syncedAt: null, ...o,
  });

  it('limite e disponível são os do banco, não os digitados', () => {
    const [card] = attachBanks([acc({ creditLimitCents: 3000000 })], [row('k', 'gold', { limitCents: 2400000, availableCents: 400000, balanceCents: 2000000 })]);
    const d = base({ accounts: [card] });
    expect(cardAvailableCents(d, 'k')).toBe(400000);
    expect(cardCommittedCents(d, 'k')).toBe(2000000);
  });

  it('limite ajustado abaixo do aprovado: vale o que está em uso', () => {
    const [card] = attachBanks([acc({})], [row('k', 'gold', { limitCents: 1200000, availableCents: 35000, balanceCents: 15000 })]);
    const d = base({ accounts: [card] });
    expect(cardLimitCents(d, 'k')).toBe(50000);
    expect(cardAvailableCents(d, 'k')).toBe(35000);
  });

  it('cartão com nome genérico herda o banco da conta da mesma conexão', () => {
    const [card] = attachBanks([acc({})], [row(null, 'Nu Pagamentos S.A.'), row('k', 'gold', { level: 'GOLD' })]);
    expect(accountLabel(card)).toBe('Nubank Gold');
    expect(accountLabel(acc({ name: 'Meu cartão' }))).toBe('Meu cartão');
  });
});
