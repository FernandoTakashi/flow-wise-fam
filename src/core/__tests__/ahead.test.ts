import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, Recurrence, Transaction } from '@/types';
import {
  aheadEntries, amountSuggestion, cashAhead, computeBudget, computeInvoiceView, fixoCandidates, fixoQuestions, isOnce, recurrenceOccurrences, type FinanceData,
} from '@/core';

const acc = (o: Partial<Account>): Account => ({ id: 'cc', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'cc', kind: 'expense', amountCents: 0, date: '2026-06-15',
  refMonth: 6, refYear: 2026, status: 'cleared', description: 'Loja', shared: false, source: 'import', splits: [], ...o,
});
const once = (o: Partial<Recurrence> = {}): Recurrence => ({
  id: 'o', walletId: 'w', description: 'Dentista', kind: 'expense', amountCents: 20000, day: 25, frequency: 'monthly', startDate: '2026-06-25', endDate: '2026-06-25',
  accountId: 'cc', active: true, autopay: false, variableAmount: false, shared: false, installmentsDone: 0, ...o,
});
const inv: CardInvoice = { id: 'i6', walletId: 'w', accountId: 'meu', refMonth: 6, refYear: 2026, closingDate: '2026-07-03', dueDate: '2026-07-10', status: 'open' };
const base = (o: Partial<FinanceData>): FinanceData => ({
  transactions: [tx({ kind: 'income', amountCents: 500000, date: '2026-06-01', description: 'Salário' })],
  accounts: [acc({ openingBalanceCents: 100000 }), acc({ id: 'meu', kind: 'card', name: 'Meu', closingDay: 3, dueDay: 10 })],
  categories: [], categoryBudgets: [], recurrences: [], invoices: [inv], investments: [], members: [], periodLocks: [], otherPeople: [], today: '2026-06-20', ...o,
});

describe('gasto lançado antes do banco', () => {
  it('é o que começa e acaba no mesmo dia', () => {
    expect(isOnce(once())).toBe(true);
    expect(isOnce(once({ endDate: null }))).toBe(false);
    expect(isOnce(once({ endDate: '2026-06-30' }))).toBe(false);
  });

  it('na conta: já sai do livre e conta como dia a dia, não como conta fixa', () => {
    const empty = base({}); const d = base({ recurrences: [once()] });
    const [b0, b] = [computeBudget(empty, 5, 2026), computeBudget(d, 5, 2026)];
    expect(b.billsCents).toBe(b0.billsCents);
    expect(b.everydayCents - b0.everydayCents).toBe(20000);
    expect(b.leftCents - b0.leftCents).toBe(-20000);
    expect(cashAhead(empty).freeCents - cashAhead(d).freeCents).toBe(20000);
  });

  it('no cartão: aparece na fatura prevista e também não vira conta fixa', () => {
    const d = base({ recurrences: [once({ accountId: 'meu' })] });
    expect(computeInvoiceView(d, 'meu', 5, 2026).rows.map((r) => [r.key, r.name, r.projected])).toEqual([['proj:o', 'Dentista', true]]);
    const b = computeBudget(d, 5, 2026);
    expect([b.billsCents, b.everydayCents]).toEqual([0, 20000]);
  });

  it('quando o banco registra, conta uma vez só, pelo valor do banco', () => {
    const d = base({ recurrences: [once()] });
    const linked = { ...d, transactions: [...d.transactions, tx({ amountCents: 21000, date: '2026-06-18', recurrenceId: 'o', occMonth: 6, occYear: 2026 })] };
    const b = computeBudget(linked, 5, 2026);
    expect([b.billsCents, b.everydayCents]).toEqual([0, 21000]);
    expect(aheadEntries(d).map((r) => r.id)).toEqual(['o']);
    expect(aheadEntries(linked)).toEqual([]);
    expect(amountSuggestion(linked, linked.recurrences[0])).toBeNull();
  });

  it('só sugere o que é da mesma conta e não veio antes', () => {
    const d = base({ recurrences: [once({ startDate: '2026-06-19', endDate: '2026-06-19', day: 19 })], accounts: [...base({}).accounts, acc({ id: 'c2' })] });
    const t = (id: string, date: string, accountId = 'cc') => tx({ id, amountCents: 19000, date, accountId });
    const all = { ...d, transactions: [t('velho', '2026-06-10'), t('certo', '2026-06-20'), t('outra', '2026-06-20', 'c2')] };
    expect(fixoCandidates(all, recurrenceOccurrences(all, 5, 2026)[0]).map((x) => x.id)).toEqual(['certo']);
  });

  it('valor igual já no banco vira pergunta', () => {
    const d = base({ recurrences: [once({ startDate: '2026-06-19', endDate: '2026-06-19', day: 19 })] });
    const t = tx({ id: 'b', amountCents: 20000, date: '2026-06-18', description: 'PIX ENVIADO CLINICA' });
    expect(fixoQuestions({ ...d, transactions: [...d.transactions, t] }).map((q) => q.tx.id)).toEqual(['b']);
  });
});
