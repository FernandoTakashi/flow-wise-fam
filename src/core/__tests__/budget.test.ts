import { describe, it, expect } from 'vitest';
import type { Category, CategoryBudget, Recurrence, Transaction } from '@/types';
import type { FinanceData } from '@/core';
import { categoryHistory, computeBudget, fixedIncomeCents, investedCents, monthSummary } from '@/core';

const cat = (o: Partial<Category>): Category => ({
  id: 'c', walletId: 'w', name: 'Categoria', kind: 'expense', icon: null, color: null,
  archived: false, budgetGroup: null, ...o,
});
const budget = (o: Partial<CategoryBudget>): CategoryBudget => ({
  id: 'b', walletId: 'w', categoryId: 'c', amountCents: 0, ...o,
});
const rec = (o: Partial<Recurrence>): Recurrence => ({
  id: 'r', walletId: 'w', description: 'Aluguel', kind: 'expense', amountCents: 100000,
  categoryId: null, accountId: null, day: 10, frequency: 'monthly', startDate: '2026-01-01', endDate: null,
  active: true, autopay: false, variableAmount: false, shared: false,
  installmentsTotal: null, installmentsDone: 0, ...o,
});
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'a', kind: 'expense',
  amountCents: 0, date: '2026-06-15', refMonth: 6, refYear: 2026, status: 'cleared', description: '',
  categoryId: null, memberId: null, cardInvoiceId: null, recurrenceId: null, occMonth: null, occYear: null,
  installmentGroup: null, installmentNo: null, installmentOf: null, transferPeerId: null, note: null,
  shared: false, createdBy: null, source: 'app', splits: [], ...o,
});

const base = (o: Partial<FinanceData> = {}): FinanceData => ({
  transactions: [], accounts: [], categories: [], categoryBudgets: [], recurrences: [], invoices: [],
  investments: [], members: [], periodLocks: [], today: '2026-06-20', ...o,
});

describe('fixedIncomeCents', () => {
  it('soma só recorrências de entrada ativas no mês, ignora despesas e inativas', () => {
    const d = base({
      recurrences: [
        rec({ id: 'salario', kind: 'income', amountCents: 500000 }),
        rec({ id: 'freela', kind: 'income', amountCents: 80000, active: false }),
        rec({ id: 'aluguel', kind: 'expense', amountCents: 150000 }),
      ],
    });
    expect(fixedIncomeCents(d, 5, 2026)).toBe(500000); // junho
  });
});

describe('investedCents', () => {
  const move = (o: Partial<Transaction>) => tx({ kind: 'transfer', investMove: true, ...o });

  it('é o aplicado menos o resgatado no mês; outras transferências e o previsto não contam', () => {
    const d = base({
      transactions: [
        move({ amountCents: 30000 }),
        move({ amountCents: 10000, transferCredit: true }),
        move({ amountCents: 20000, refMonth: 7 }),
        move({ amountCents: 5000, status: 'pending' }),
        tx({ kind: 'transfer', amountCents: 70000 }),
      ],
    });
    expect(investedCents(d, 5, 2026)).toBe(20000);
  });

  it('aplicar e resgatar tudo no mesmo mês não é guardar', () => {
    const d = base({ transactions: [move({ amountCents: 90000 }), move({ amountCents: 90100, transferCredit: true })] });
    expect(investedCents(d, 5, 2026)).toBe(-100);
  });
});

describe('computeBudget', () => {
  const salary = rec({ id: 'salario', kind: 'income', amountCents: 500000 });
  const rent = rec({ id: 'aluguel', amountCents: 150000, categoryId: 'casa' });

  it('metade pras contas fixas, 30% pro dia a dia e 20% pra guardar', () => {
    const d = base({
      recurrences: [salary, rent], categories: [cat({ id: 'mercado' })],
      transactions: [tx({ amountCents: 40000, categoryId: 'mercado' }), tx({ amountCents: 10000 })],
    });
    const b = computeBudget(d, 5, 2026);
    expect(b).toMatchObject({ incomeCents: 500000, billsCents: 150000, fixedCapCents: 250000, saveTargetCents: 100000, everydayCapCents: 150000, roomCents: 150000, everydayCents: 50000, leftCents: 100000 });
    // gasto sem categoria também conta, sem ninguém precisar classificar
    expect(b.rows.map((r) => [r.categoryId, r.spentCents])).toEqual([['mercado', 40000], [null, 10000]]);
  });

  it('fixa paga usa o valor real e não conta de novo no dia a dia', () => {
    const d = base({
      recurrences: [salary, rent], categories: [cat({ id: 'casa' })],
      transactions: [
        tx({ amountCents: 160000, categoryId: 'casa', recurrenceId: 'aluguel', occMonth: 6, occYear: 2026 }),
        tx({ amountCents: 20000, categoryId: 'casa' }),
      ],
    });
    const b = computeBudget(d, 5, 2026);
    expect(b).toMatchObject({ billsCents: 160000, everydayCents: 20000 });
    expect(b.rows[0]).toMatchObject({ spentCents: 180000, fixedCents: 160000 });
  });

  it('gasto ligado a uma conta que já acabou não some: vira dia a dia', () => {
    const d = base({
      recurrences: [salary, { ...rent, active: false }], categories: [cat({ id: 'casa' })],
      transactions: [tx({ amountCents: 150000, categoryId: 'casa', recurrenceId: 'aluguel', occMonth: 6, occYear: 2026 })],
    });
    const b = computeBudget(d, 5, 2026);
    expect(b).toMatchObject({ billsCents: 0, everydayCents: 150000 });
    expect(b.rows[0]).toMatchObject({ spentCents: 150000, fixedCents: 0 });
  });

  it('conta paga adiantada conta só no mês em que saiu, e o total bate com o de Meses', () => {
    const d = base({
      recurrences: [salary, rent],
      transactions: [
        tx({ amountCents: 150000, recurrenceId: 'aluguel', occMonth: 6, occYear: 2026 }),
        tx({ amountCents: 155000, date: '2026-06-30', recurrenceId: 'aluguel', occMonth: 7, occYear: 2026 }),
        tx({ kind: 'income', amountCents: 510000, recurrenceId: 'salario', occMonth: 6, occYear: 2026 }),
        tx({ amountCents: 20000 }),
      ],
    });
    expect(computeBudget(d, 5, 2026)).toMatchObject({ billsCents: 305000, everydayCents: 20000, incomeCents: 510000 });
    expect(computeBudget(d, 6, 2026).billsCents).toBe(0);
    const m = monthSummary(d, 5, 2026);
    expect(m.expenseRealizedCents + m.pendingExpenseCents).toBe(325000);
  });

  it('fixa no cartão que cai depois do fechamento conta na fatura seguinte, como em Meses', () => {
    const card = { id: 'k', walletId: 'w', name: 'Cartão', kind: 'card' as const, openingBalanceCents: 0, closingDay: 29, dueDay: 6, archived: false };
    const d = base({
      accounts: [card], recurrences: [rec({ id: 'plano', amountCents: 5000, accountId: 'k', day: 30, startDate: '2026-05-01' })],
      invoices: [{ id: 'i', walletId: 'w', accountId: 'k', refMonth: 6, refYear: 2026, closingDate: '2026-06-29', dueDate: '2026-07-06', status: 'open' }],
      transactions: [tx({ accountId: 'k', cardInvoiceId: 'i', amountCents: 5500, date: '2026-05-30', recurrenceId: 'plano', occMonth: 5, occYear: 2026, source: 'import' })],
    });
    expect(computeBudget(d, 5, 2026).billsCents).toBe(5500);
    expect(computeBudget(d, 6, 2026).billsCents).toBe(5000);
    const m = monthSummary(d, 5, 2026);
    expect(m.expenseRealizedCents + m.pendingExpenseCents).toBe(5500);
  });

  it('a entrada além do salário aumenta o dia a dia e o guardar, não o teto das contas fixas', () => {
    const d = base({ recurrences: [salary], transactions: [tx({ kind: 'income', amountCents: 80000 })] });
    expect(computeBudget(d, 5, 2026)).toMatchObject({ incomeCents: 580000, fixedBaseCents: 500000, fixedCapCents: 250000, everydayCapCents: 174000, saveTargetCents: 116000 });
  });

  it('sem entrada fixa cadastrada, o teto das contas fixas usa o que entrou', () => {
    const d = base({ transactions: [tx({ kind: 'income', amountCents: 80000 })] });
    expect(computeBudget(d, 5, 2026)).toMatchObject({ fixedBaseCents: 80000, fixedCapCents: 40000 });
  });

  it('a meta escolhida vale no lugar da sugestão, inclusive zero', () => {
    const d = base({ recurrences: [salary] });
    expect(computeBudget({ ...d, saveGoalCents: 30000 }, 5, 2026)).toMatchObject({ saveTargetCents: 30000, suggestedSaveCents: 100000 });
    expect(computeBudget({ ...d, saveGoalCents: 0 }, 5, 2026).saveTargetCents).toBe(0);
  });

  it('contas fixas acima do teto encolhem o dia a dia, até não caber nada', () => {
    const room = (amountCents: number) => computeBudget(base({ recurrences: [salary, { ...rent, amountCents }] }), 5, 2026).roomCents;
    expect([250000, 300000, 450000].map(room)).toEqual([150000, 100000, 0]);
  });

  it('o normal é a média dos últimos três meses e ignora mês sem dado nenhum', () => {
    const d = base({
      categories: [cat({ id: 'mercado' }), cat({ id: 'lazer' })],
      transactions: [
        tx({ categoryId: 'mercado', amountCents: 30000, refMonth: 5 }), tx({ categoryId: 'mercado', amountCents: 50000, refMonth: 4 }),
        tx({ categoryId: 'mercado', amountCents: 43000 }), tx({ categoryId: 'lazer', amountCents: 20000 }),
      ],
    });
    const [mercado, lazer] = computeBudget(d, 5, 2026).rows;
    // passou só R$ 30 do normal: não é notícia
    expect(mercado).toMatchObject({ normalCents: 40000, overCents: 0 });
    expect(lazer).toMatchObject({ normalCents: 0, overCents: 20000 });
  });

  it('com limite, vale o limite: qualquer valor acima conta, e sem gasto a categoria aparece', () => {
    const d = base({
      categories: [cat({ id: 'mercado' }), cat({ id: 'lazer' })], categoryBudgets: [budget({ categoryId: 'mercado', amountCents: 40000 }), budget({ categoryId: 'lazer', amountCents: 9000 })],
      transactions: [tx({ categoryId: 'mercado', amountCents: 41000 })],
    });
    expect(computeBudget(d, 5, 2026).rows).toMatchObject([{ limitCents: 40000, overCents: 1000 }, { categoryId: 'lazer', spentCents: 0, limitCents: 9000 }]);
  });

  it('estorno do cartão devolve o gasto, e o que a fatura cobra sem detalhar entra no dia a dia', () => {
    const card = { id: 'k', walletId: 'w', name: 'Cartão', kind: 'card' as const, openingBalanceCents: 0, closingDay: 29, dueDay: 6, archived: false };
    const d = base({
      accounts: [card], categories: [cat({ id: 'compras' })],
      invoices: [{ id: 'i', walletId: 'w', accountId: 'k', refMonth: 6, refYear: 2026, closingDate: '2026-06-29', dueDate: '2026-07-06', status: 'closed', bankTotalCents: 90000 }],
      transactions: [
        tx({ accountId: 'k', cardInvoiceId: 'i', categoryId: 'compras', amountCents: 70000, source: 'import' }),
        tx({ accountId: 'k', cardInvoiceId: 'i', categoryId: 'compras', amountCents: 10000, kind: 'income', source: 'import' }),
      ],
    });
    const b = computeBudget(d, 5, 2026);
    expect(b.rows[0].spentCents).toBe(60000);
    expect(b).toMatchObject({ undetailedCents: 30000, everydayCents: 90000, incomeCents: 0 });
  });
});

describe('categoryHistory', () => {
  it('traz os últimos meses em ordem, terminando no pedido, e vira o ano', () => {
    const d = base({ transactions: [tx({ categoryId: 'c', amountCents: 500, refMonth: 12, refYear: 2025 }), tx({ categoryId: 'c', amountCents: 900, refMonth: 2 })] });
    expect(categoryHistory(d, 'c', 1, 2026, 3)).toEqual([{ month: 11, year: 2025, cents: 500 }, { month: 0, year: 2026, cents: 0 }, { month: 1, year: 2026, cents: 900 }]);
  });
});
