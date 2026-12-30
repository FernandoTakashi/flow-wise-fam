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

describe('parcela que o banco ainda não listou', () => {
  const parcel = (no: number, refMonth: number, o: Partial<Transaction> = {}): Transaction => ({
    ...buy('dez', 5000, refMonth, 2026), id: `p${no}`, description: `LOJA EXEMPLO${no}/21`, installmentNo: no, installmentOf: 21, date: '2026-10-30', ...o,
  });
  const view = (transactions: Transaction[], month: number, year: number, o: Partial<FinanceData> = {}) =>
    computeInvoiceView(base({ transactions, ...o }), 'k', month, year);

  it('entra como prevista na fatura aberta e nas próximas, até a última', () => {
    const v = view([parcel(13, 10), parcel(14, 11)], 11, 2026);
    expect(v).toMatchObject({ totalCents: 5000, dueCents: 5000, projectedCents: 5000 });
    expect(v.rows).toMatchObject([{ description: 'LOJA EXEMPLO', installmentNo: 15, installmentOf: 21, projected: true, dateISO: '2026-11-30' }]);
    expect(view([parcel(14, 11)], 5, 2027).rows).toMatchObject([{ installmentNo: 21 }]);
    expect(view([parcel(14, 11)], 6, 2027).rows).toHaveLength(0);
  });

  it('continua depois de fechar e some quando o banco publica o total', () => {
    expect(view([parcel(14, 11)], 11, 2026, { today: '2027-01-05' })).toMatchObject({ phase: 'closed', projectedCents: 5000 });
    const published = { ...jan, status: 'closed' as const, bankTotalCents: 5000 };
    expect(view([parcel(14, 11)], 11, 2026, { today: '2027-01-05', invoices: [dez, published] }).rows).toHaveLength(0);
  });

  it('não repete a que já está listada, nem antecipada, nem compra parada', () => {
    expect(view([parcel(14, 11), parcel(15, 12, { cardInvoiceId: 'jan' })], 11, 2026).rows).toMatchObject([{ projected: false }]);
    expect(view([parcel(14, 11), parcel(15, 11)], 11, 2026).rows.filter((r) => r.installmentNo === 15)).toHaveLength(0);
    expect(view([parcel(11, 8)], 11, 2026).rows).toHaveLength(0);
  });
});

describe('fatura aberta pelo limite usado', () => {
  const card = (balanceCents: number) => [acc({ bank: { balanceCents, ownerId: 'u' } as Account['bank'] })];
  const fev = inv('fev', 1, 2027, { closingDate: '2027-02-03', dueDate: '2027-02-10' });
  const next = buy('fev', 2000, 1, 2027);
  const d = (balanceCents: number, o: Partial<FinanceData> = {}) =>
    base({ accounts: card(balanceCents), invoices: [dez, jan, fev], transactions: [...base({}).transactions, next], ...o });

  it('soma o que já usou o limite e o banco ainda não listou', () => {
    expect(computeInvoiceView(d(12500), 'k', 11, 2026)).toMatchObject({ totalCents: 10500, dueCents: 10500, undetailedCents: 1500, projectedCents: 10500 });
    expect(computeInvoiceView(d(12500), 'k', 0, 2027)).toMatchObject({ totalCents: 2000, undetailedCents: 0 });
  });

  it('banco atrasado ou igual não mexe no que foi listado', () => {
    for (const used of [11000, 11050, 4000]) expect(computeInvoiceView(d(used), 'k', 11, 2026)).toMatchObject({ totalCents: 9000, undetailedCents: 0 });
  });

  it('pagamento adiantado que não era desta fatura deixa de abater', () => {
    const paid = { ...jan, bankPaidCents: 9000 };
    expect(computeInvoiceView(d(12500, { invoices: [dez, paid, fev] }), 'k', 11, 2026)).toMatchObject({ dueCents: 10500, paidCents: 0 });
  });

  it('com a anterior fechada e sem total do banco, não chuta de quem é a sobra', () => {
    const closed = { ...dez, status: 'closed' as const, bankTotalCents: null, bankPaidCents: 0 };
    expect(computeInvoiceView(d(40000, { invoices: [closed, jan, fev] }), 'k', 11, 2026).undetailedCents).toBe(0);
  });

  it('fixo do cartão que já venceu não conta duas vezes', () => {
    const gym = { id: 'r', walletId: 'w', description: 'Academia', kind: 'expense', amountCents: 1000, accountId: 'k', day: 20, startDate: '2026-12-01', active: true } as FinanceData['recurrences'][number];
    expect(computeInvoiceView(d(12500, { recurrences: [gym] }), 'k', 11, 2026)).toMatchObject({ dueCents: 10500, projectedCents: 10500 });
  });
});

describe('fatura de hoje', () => {
  it('mostra a do mês atual, não a do mês anterior que já foi paga', () => {
    expect(cardNow(base({}), 'k')).toMatchObject({ phase: 'open', totalCents: 9000, dueISO: '2027-01-10' });
    expect(computeInvoiceView(base({}), 'k', 10, 2026).phase).toBe('paid');
  });

  it('a do mês já paga continua na frente, mesmo com a próxima já devendo', () => {
    const paid = { ...jan, status: 'paid' as const, bankTotalCents: 9000, bankPaidCents: 9000 };
    const fev = inv('fev', 1, 2027, { closingDate: '2027-02-03', dueDate: '2027-02-10' });
    const d = base({ invoices: [dez, paid, fev], transactions: [buy('jan', 9000, 12, 2026), buy('fev', 2000, 1, 2027)] });
    expect(cardNow(d, 'k')).toMatchObject({ phase: 'paid', refMonth: 12, totalCents: 9000 });
    expect(computeInvoiceView(d, 'k', 0, 2027)).toMatchObject({ phase: 'open', dueCents: 2000 });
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
