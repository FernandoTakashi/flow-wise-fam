import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Recurrence, Transaction } from '@/types';
import { advice, available, availableText, cashAhead, type FinanceData } from '@/core';

const conta = (openingBalanceCents: number) => ({ id: 'c', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents, archived: false }) as Account;
const cartao = { id: 'k', walletId: 'w', name: 'Cartão', kind: 'card', openingBalanceCents: 0, closingDay: 28, dueDay: 5, archived: false } as Account;
const fixo = (id: string, kind: 'income' | 'expense', day: number, amountCents: number, o: Partial<Recurrence> = {}): Recurrence => ({
  id, walletId: 'w', description: id, kind, amountCents, accountId: 'c', day, frequency: 'monthly', startDate: '2026-07-01', active: true,
  autopay: false, variableAmount: false, shared: false, installmentsDone: 0, ...o,
});
const tx = (o: Partial<Transaction>) => ({
  id: Math.random().toString(36), walletId: 'w', accountId: 'c', kind: 'expense', amountCents: 0, date: '2026-06-10', refMonth: 6, refYear: 2026,
  status: 'cleared', description: '', source: 'import', splits: [], ...o,
}) as Transaction;
const fatura = { id: 'f', walletId: 'w', accountId: 'k', refMonth: 6, refYear: 2026, closingDate: '2026-06-28', dueDate: '2026-07-05', status: 'open' } as CardInvoice;
const salario = fixo('Salário', 'income', 15, 500000);
const base = (saldo: number, o: Partial<FinanceData> = {}): FinanceData => ({
  transactions: [], accounts: [conta(saldo), cartao], categories: [], categoryBudgets: [], recurrences: [salario], invoices: [fatura],
  investments: [], members: [], periodLocks: [], today: '2026-06-20', ...o,
});
const plain = (s: string) => s.replace(/\u00a0/g, ' ');

describe('available', () => {
  it('desconta a fatura que ainda vai vencer, e gasto de mês passado não vira média', () => {
    const d = base(100000, { transactions: [
      tx({ accountId: 'k', amountCents: 60000, cardInvoiceId: 'f' }),
      tx({ amountCents: 900000, date: '2026-05-10', refMonth: 5 }), tx({ kind: 'income', amountCents: 900000, date: '2026-05-10', refMonth: 5 }),
    ] });
    expect(available(d, 5, 2026)).toMatchObject({ cents: 40000, by: 'cash', cashCents: 40000, tightISO: '2026-07-05', planCents: null });
  });

  it('vale o menor: com dinheiro sobrando, quem manda é o orçamento', () => {
    const d = base(2000000, { recurrences: [{ ...salario, startDate: '2026-06-01' }], transactions: [tx({ amountCents: 50000 })] });
    expect(available(d, 5, 2026)).toMatchObject({ cents: 100000, by: 'plan', planCents: 100000 });
  });

  it('faltando nas contas, diz quanto, até quando e o dia em que volta a sobrar', () => {
    const d = base(100000, { transactions: [tx({ accountId: 'k', amountCents: 160000, cardInvoiceId: 'f' })] });
    const a = available(d, 5, 2026)!;
    expect(a).toMatchObject({ cents: -60000, by: 'cash', tightISO: '2026-07-05', backISO: '2026-07-15' });
    const say = availableText(a, d.today);
    expect(say.ok).toBe(false);
    expect(plain(say.text)).toContain('Faltam R$ 600,00');
    expect(say.text).toContain('15 jul');
    expect(advice(d).find((x) => x.kind === 'save')).toBeUndefined();
  });

  it('conta que vence no dia do salário sai antes, igual ao Falta até da tela Agora', () => {
    const d = base(10000, { recurrences: [salario, fixo('Luz', 'expense', 15, 24000)] });
    expect(available(d, 5, 2026)).toMatchObject({ cents: -14000, tightISO: '2026-07-15', backISO: '2026-07-15' });
    expect(cashAhead(d).freeCents).toBe(-14000);
  });

  it('empréstimo que começa depois já aperta o que dá para gastar hoje', () => {
    const loan = fixo('Empréstimo', 'expense', 5, 80000, { startDate: '2026-08-01', installmentsTotal: 2 });
    const semSalario = (recurrences: Recurrence[]) => available(base(100000, { recurrences }), 5, 2026)!.cents;
    expect(semSalario([])).toBe(100000);
    expect(semSalario([loan])).toBe(-60000);
  });

  it('mês que vem parte do fim dele, já com o que entra; mês que passou não tem resposta', () => {
    const d = base(10000, { recurrences: [salario, fixo('Aluguel', 'expense', 20, 480000)] });
    // julho: 100 + 5.000 - 4.800; pelo orçamento as contas fixas já tomam quase tudo
    expect(available(d, 6, 2026)).toMatchObject({ cashCents: 30000, planCents: 0, cents: 0, by: 'plan' });
    expect(available(d, 4, 2026)).toBeNull();
  });

  it('sem conta conectada vale só o orçamento', () => {
    expect(available(base(0, { accounts: [], invoices: [] }), 6, 2026)).toMatchObject({ by: 'plan', cashCents: null, cents: 150000 });
  });
});
