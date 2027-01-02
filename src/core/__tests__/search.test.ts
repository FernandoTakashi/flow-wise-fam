import { describe, expect, it } from 'vitest';
import type { Account, Category, Recurrence, Transaction, WalletMember } from '@/types';
import { bankProblem, groupTx, linkRefunds, openDebts, othersBalances, searchTx, type FinanceData } from '@/core';
import { chargeMessage } from '@/lib/chargeMessage';

const acc = (o: Partial<Account>): Account => ({ id: 'cc', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'cc', kind: 'expense', amountCents: 1000, date: '2026-06-15',
  refMonth: 6, refYear: 2026, status: 'cleared', description: 'Loja', shared: false, source: 'import', splits: [], ...o,
} as Transaction);
const base = (transactions: Transaction[], o: Partial<FinanceData> = {}): FinanceData => {
  const accounts = [acc({}), acc({ id: 'k', kind: 'card', name: 'Cartão', closingDay: 3, dueDay: 10 })];
  return {
    transactions: linkRefunds(transactions, accounts), accounts, categories: [{ id: 'tra', walletId: 'w', name: 'Transporte', kind: 'expense', archived: false } as Category],
    categoryBudgets: [], recurrences: [], invoices: [], investments: [], periodLocks: [], today: '2026-06-20',
    members: [{ walletId: 'w', userId: 'ana', role: 'owner', profile: { id: 'ana', name: 'Ana Lima' } } as WalletMember],
    otherPeople: [{ id: 'bia', walletId: 'w', name: 'Bia', since: '2026-05-01', openingCents: 0, archived: false }], ...o,
  };
};

describe('searchTx', () => {
  const uber = (o: Partial<Transaction>) => tx({ accountId: 'k', description: 'UBER *TRIP', categoryId: 'tra', ...o });
  const d = base([
    uber({ amountCents: 2000, date: '2026-04-28', refMonth: 5 }), uber({ amountCents: 3000 }),
    uber({ amountCents: 4000, date: '2026-07-20', refMonth: 7 }),
    uber({ id: 'x', amountCents: 5000, description: 'Drogaria São João', categoryId: null }),
    tx({ accountId: 'k', kind: 'income', amountCents: 5000, description: 'CANCELAMENTO DE COMPRA - Drogaria São João' }),
    tx({ amountCents: 9000, description: 'Pix enviado Bia', otherPersonId: 'bia' }),
  ]);

  it('soma pelo nome, sem ligar pra acento, no mês da fatura; o que ainda vem não entra sem pedir', () => {
    expect(searchTx(d, { kind: 'expense', texts: ['uber'] })).toMatchObject({ cents: 5000, count: 2 });
    expect(searchTx(d, { kind: 'expense', texts: ['Úber'], fromMonth: '2026-05', toMonth: '2026-05' }).cents).toBe(2000);
    expect(searchTx(d, { kind: 'expense', texts: ['uber'], fromMonth: '2026-07', toMonth: '2026-07' }).cents).toBe(4000);
    expect(searchTx(d, { kind: 'expense', texts: ['uber'], fromDate: '2026-06-01', toDate: '2026-06-20' }).cents).toBe(3000);
  });
  it('compra cancelada dá zero, mas aparece na lista', () => {
    const r = searchTx(d, { kind: 'expense', texts: ['farmacia', 'drogaria sao joao'] });
    expect(r).toMatchObject({ cents: 0, count: 0 });
    expect(r.txs.map((t) => t.id)).toEqual(['x']);
  });
  it('dinheiro de outra pessoa fica fora do total e é dito à parte', () => {
    expect(searchTx(d, { kind: 'expense', texts: ['bia'] })).toMatchObject({ cents: 0, count: 0, othersCents: 9000 });
  });
  it('acha pela conta fixa ligada, mesmo quando o banco só diz o nome de quem recebeu', () => {
    const r = base([tx({ description: 'Pix enviado Tereza Lima', recurrenceId: 'alu', amountCents: 200000 })], { recurrences: [{ id: 'alu', description: 'Aluguel' } as Recurrence] });
    expect(searchTx(r, { kind: 'expense', texts: ['aluguel'] }).cents).toBe(200000);
  });
  it('os grupos somam o total: mês na ordem do tempo, o resto do maior pro menor', () => {
    const r = searchTx(d, { kind: 'expense', categoryId: 'tra' });
    expect(groupTx(d, r.all, 'month').map((g) => [g.name, g.cents])).toEqual([['maio de 2026', 2000], ['junho de 2026', 3000]]);
    expect(groupTx(d, r.all, 'place')).toMatchObject([{ cents: 5000, count: 2 }]);
    expect(groupTx(d, r.all, 'category')).toEqual([{ key: 'tra', name: 'Transporte', cents: 5000, count: 2 }]);
  });
});

describe('cobrança', () => {
  const theirs = (o: Partial<Transaction>) => tx({ otherPersonId: 'bia', ...o });
  const balance = (list: Transaction[], openingCents = 0) =>
    othersBalances(base(list, { otherPeople: [{ id: 'bia', walletId: 'w', name: 'Bia', since: '2026-05-01', openingCents, archived: false }] }))[0];

  it('o que a pessoa mandou quita primeiro o mais antigo, e a lista soma o que ela deve', () => {
    const b = balance([
      theirs({ amountCents: 10000, date: '2026-05-10', description: 'Loja Um' }), theirs({ amountCents: 8000, date: '2026-05-20', description: 'Loja Dois' }),
      theirs({ kind: 'income', amountCents: 7000, date: '2026-06-05', description: 'Pix recebido Bia' }),
    ], -5000);
    const debts = openDebts(b);
    expect(debts.map((x) => x.leftCents)).toEqual([8000, 8000]);
    expect(debts.reduce((s, x) => s + x.leftCents, 0)).toBe(-b.cents);
    const text = chargeMessage(b, '2026-06-20');
    expect(text).toContain('• Loja Um (10/05): falta R$ 80,00 de R$ 100,00');
    expect(text).toContain('Total: R$ 160,00');
    expect(text).toContain('Já descontei');
    expect(text).not.toContain('Saldo anterior');
  });
  it('Pix feito com o dinheiro dela que já estava aqui não é cobrado: falta a compra no cartão, que sai depois', () => {
    const d = base([
      theirs({ id: 'cartao', accountId: 'k', cardInvoiceId: 'f', amountCents: 9000, date: '2026-06-01', description: 'Loja Um' }),
      theirs({ id: 'pix', amountCents: 17000, date: '2026-06-16', description: 'Pix enviado Ana' }),
    ], {
      accounts: [{ id: 'cc', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false }, { id: 'k', walletId: 'w', name: 'Cartão', kind: 'card', openingBalanceCents: 0, archived: false }],
      invoices: [{ id: 'f', walletId: 'w', accountId: 'k', refMonth: 6, refYear: 2026, closingDate: '2026-07-01', dueDate: '2026-07-08', status: 'open' }],
      otherPeople: [{ id: 'bia', walletId: 'w', name: 'Bia', since: '2026-05-01', openingCents: 20000, archived: false }],
    });
    const of = (x: FinanceData) => openDebts(othersBalances(x)[0]).map((y) => [y.entry.tx?.id, y.leftCents]);
    expect(of(d)).toEqual([['cartao', 6000]]);
    expect(chargeMessage(othersBalances(d)[0], '2026-06-20')).not.toContain('Pix enviado');
    // fatura paga adiantada hoje e Pix de hoje: o dinheiro dela foi para o Pix
    const sameDay = { ...d, today: '2026-06-16', invoices: d.invoices.map((i) => ({ ...i, status: 'paid' as const })) };
    expect(of(sameDay)).toEqual([['cartao', 6000]]);
  });
  it('compra devolvida abate ela mesma', () => {
    const b = balance([theirs({ amountCents: 10000, date: '2026-05-10', description: 'Loja Um' }), theirs({ id: 'c', amountCents: 4000, date: '2026-05-20', description: 'Loja Dois' })]);
    const back = tx({ refundOf: 'c', kind: 'income', amountCents: 4000 });
    const debts = openDebts({ cents: b.cents + 4000, entries: [{ key: 'r', kind: 'tx', id: 'r', dateISO: '2026-06-01', outISO: '2026-06-01', cents: 4000, tx: back }, ...b.entries] });
    expect(debts.map((x) => [x.entry.tx?.description, x.leftCents])).toEqual([['Loja Um', 10000]]);
  });
  it('quem não deve nada não é cobrado', () => {
    expect(openDebts(balance([theirs({ kind: 'income' })]))).toEqual([]);
  });
});

describe('bankProblem', () => {
  const now = Date.parse('2026-06-20T12:00:00Z');
  const of = (o: Partial<Parameters<typeof bankProblem>[0]>) => bankProblem({ status: 'UPDATED', consentExpiresAt: null, lastSyncedAt: '2026-06-20T00:00:00Z', ...o }, now)?.kind ?? null;
  it('em dia não diz nada; parado, vencendo ou vencido diz', () => {
    expect(of({})).toBeNull();
    expect(of({ consentExpiresAt: '2026-09-20T00:00:00Z' })).toBeNull();
    expect(of({ lastSyncedAt: '2026-06-18T00:00:00Z' })).toBeNull();
    expect(of({ lastSyncedAt: '2026-06-17T00:00:00Z' })).toBe('stale');
    expect(of({ consentExpiresAt: '2026-06-30T00:00:00Z' })).toBe('expiring');
    expect(of({ consentExpiresAt: '2026-06-20T00:00:00Z' })).toBe('expired');
    expect(of({ status: 'LOGIN_ERROR' })).toBe('expired');
    expect(of({ status: 'NOVO' })).toBe('unknown');
  });
});
