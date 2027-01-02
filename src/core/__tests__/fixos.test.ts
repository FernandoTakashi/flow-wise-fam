import { describe, expect, it } from 'vitest';
import type { FinanceData } from '@/core';
import { amountSuggestion, computeBudget, endOfFixo, fixoCandidates, fixoQuestions, openFixosFor, recurrenceOccurrences } from '@/core';
import type { Recurrence, Transaction } from '@/types';

const rent = {
  id: 'r', walletId: 'w', description: 'Aluguel', kind: 'expense', amountCents: 80000, accountId: null, day: 10,
  startDate: '2026-01-01', endDate: null, active: true, installmentsTotal: null, installmentsDone: 0,
} as unknown as Recurrence;
const tx = (id: string, date: string, amountCents: number, o: Partial<Transaction> = {}): Transaction => ({
  id, walletId: 'w', accountId: 'c', kind: 'expense', amountCents, date, refMonth: Number(date.slice(5, 7)), refYear: 2026,
  status: 'cleared', description: 'Transferência enviada|FULANA DE TESTE', source: 'import', shared: false, splits: [], ...o,
});
const paid = (month: number, amountCents: number) =>
  tx(`p${month}`, `2026-${String(month).padStart(2, '0')}-10`, amountCents, { recurrenceId: 'r', occMonth: month, occYear: 2026 });
const base = (transactions: Transaction[], o: Partial<FinanceData> = {}): FinanceData => ({
  transactions, accounts: [], categories: [], categoryBudgets: [], recurrences: [rent], invoices: [], investments: [],
  members: [], periodLocks: [], today: '2026-12-12', ...o,
});

describe('valor sugerido', () => {
  it('usa o do meio dos últimos três meses; um mês fora da curva não muda', () => {
    expect(amountSuggestion(base([paid(9, 95000), paid(10, 96000), paid(11, 20000)]), rent)).toEqual({ cents: 95000, months: 3 });
    expect(amountSuggestion(base([paid(8, 99900), paid(9, 80000), paid(10, 80100), paid(11, 5000)]), rent)).toBeNull();
  });

  it('não sugere sem histórico, com "não teve", nem em parcela de empréstimo', () => {
    expect(amountSuggestion(base([]), rent)).toBeNull();
    expect(amountSuggestion(base([paid(11, 0)]), rent)).toBeNull();
    expect(amountSuggestion(base([paid(11, 95000)]), { ...rent, installmentsTotal: 10 })).toBeNull();
  });
});

describe('qual lançamento é a conta fixa', () => {
  it('pergunta só pra quem já recebeu ou no valor exato, e para depois do não', () => {
    const same = tx('a', '2026-12-10', 65000);
    const other = tx('b', '2026-12-10', 65000, { description: 'Transferência enviada|BELTRANO' });
    expect(fixoQuestions(base([paid(11, 80000), same]))).toMatchObject([{ tx: { id: 'a' }, month: 11, year: 2026 }]);
    expect(fixoQuestions(base([paid(11, 80000), other]))).toHaveLength(0);
    expect(fixoQuestions(base([paid(11, 80000), { ...other, amountCents: 80000 }]))).toHaveLength(1);
    expect(fixoQuestions(base([paid(11, 80000), { ...same, fixoDismissed: true }]))).toHaveLength(0);
    expect(fixoQuestions(base([paid(11, 80000), paid(12, 80000), same]))).toHaveLength(0);
  });

  it('na conta fixa, a lista traz primeiro quem já recebeu e deixa de fora valor muito diferente', () => {
    const d = base([paid(11, 80000), tx('x', '2026-12-09', 80500, { description: 'LOJA' }), tx('y', '2026-12-11', 30000), tx('z', '2026-12-11', 9000, { description: 'PADARIA' })]);
    const occ = recurrenceOccurrences(d, 11, 2026)[0];
    expect(fixoCandidates(d, occ).map((t) => t.id)).toEqual(['y', 'x']);
  });

  it('compra que é toda de outra pessoa não é conta fixa nossa, nem no valor exato', () => {
    const sub = { ...rent, description: 'Assinatura', accountId: 'k' } as Recurrence;
    const cards = { recurrences: [sub], accounts: [{ id: 'k', kind: 'card' }, { id: 'bia', kind: 'card', otherPersonId: 'b' }] as FinanceData['accounts'] };
    const buy = (o: Partial<Transaction>) => base([tx('a', '2026-12-10', 80000, { description: 'LOJA', ...o })], cards);
    expect(fixoQuestions(buy({ accountId: 'k' }))).toHaveLength(1);
    expect(fixoQuestions(buy({ accountId: 'bia' }))).toHaveLength(0);
    expect(fixoQuestions(buy({ accountId: 'k', otherPersonId: 'b' }))).toHaveLength(0);
    const onHers = buy({ accountId: 'bia' });
    expect(fixoCandidates(onHers, recurrenceOccurrences(onHers, 11, 2026)[0])).toHaveLength(0);
    // no cartão dela, mas marcada como nossa
    expect(fixoQuestions(buy({ accountId: 'bia', otherCents: 0 }))).toHaveLength(1);
  });

  it('no lançamento, oferece as contas fixas em aberto por perto, inclusive a marcada como "não teve"', () => {
    const t = tx('a', '2026-12-11', 65000);
    expect(openFixosFor(base([paid(11, 80000), t]), t).map((x) => x.month)).toEqual([11, 0]);
    const zero = { ...paid(12, 0), source: 'app' as const };
    expect(openFixosFor(base([zero, t]), t)[0].month).toBe(11);
    expect(openFixosFor(base([t]), { ...t, kind: 'income' })).toHaveLength(0);
  });

  it('empréstimo adiantado: oferece a próxima parcela, conta no mês em que saiu e acaba no total', () => {
    const loan = { ...rent, id: 'l', description: 'Empréstimo', day: 2, startDate: '2026-12-01', installmentsTotal: 3, accountId: 'c' } as Recurrence;
    const pay = (id: string, day: number, n?: number) => tx(id, `2026-12-${String(day).padStart(2, '0')}`, 80000 - day * 100, {
      description: 'Transferência enviada pelo Pix', ...(n == null ? {} : { recurrenceId: 'l', occMonth: ((11 + n) % 12) + 1, occYear: n ? 2027 : 2026 }),
    });
    const of = (list: Transaction[]) => base(list, { recurrences: [loan], accounts: [{ id: 'c', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false }], today: '2026-12-30' });
    const last = pay('c3', 26);
    expect(openFixosFor(of([pay('a1', 2, 0), pay('b2', 18, 1), last]), last).map((x) => [x.occ.installmentNo, x.month, x.year])).toEqual([[3, 1, 2027]]);

    const all = of([pay('a1', 2, 0), pay('b2', 18, 1), pay('c3', 26, 2)]);
    expect(openFixosFor(all, last)).toEqual([]);
    expect(computeBudget(all, 11, 2026)).toMatchObject({ billsCents: 235400, everydayCents: 0 });
    expect(computeBudget(all, 0, 2027).billsCents).toBe(0);
    expect(recurrenceOccurrences(all, 2, 2027)).toEqual([]);
  });
});

describe('encerrar a conta fixa', () => {
  const months = (d: FinanceData, endDate: string) => [10, 11, 12].filter((m) => recurrenceOccurrences({ ...d, recurrences: [{ ...rent, endDate }] }, m - 1, 2026).length > 0);

  it('sem pagar neste mês, some já deste mês; os passados ficam', () => {
    const d = base([paid(10, 80000), paid(11, 80000)]);
    const end = endOfFixo(d, 'r');
    expect(end).toEqual({ month: 11, year: 2026, endDate: '2026-11-30' });
    expect(months(d, end.endDate)).toEqual([10, 11]);
  });

  it('já paga neste mês, vale até o fim dele', () => {
    const d = base([paid(12, 80000)]);
    expect(endOfFixo(d, 'r')).toEqual({ month: 0, year: 2027, endDate: '2026-12-31' });
  });

  it('"não teve" não segura o mês; e quem está vendo janeiro encerra em janeiro', () => {
    const d = base([paid(12, 0)]);
    expect(endOfFixo(d, 'r').endDate).toBe('2026-11-30');
    expect(endOfFixo(d, 'r', { month: 0, year: 2027 }).endDate).toBe('2026-12-31');
    // vendo um mês antigo, não apaga os que vieram depois
    expect(endOfFixo(d, 'r', { month: 2, year: 2026 }).endDate).toBe('2026-11-30');
  });
});
