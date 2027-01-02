import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, OtherPerson, Recurrence, Transaction } from '@/types';
import { cashAhead, owedUntil, type FinanceData } from '@/core';

const acc = (o: Partial<Account>): Account => ({ id: 'cc', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'cc', kind: 'expense', amountCents: 0, date: '2026-06-15',
  refMonth: 6, refYear: 2026, status: 'cleared', description: 'Loja', shared: false, source: 'import', splits: [], ...o,
});
const inv = (accountId: string, dueDate: string, o: Partial<CardInvoice> = {}): CardInvoice => ({
  id: accountId, walletId: 'w', accountId, refMonth: 6, refYear: 2026, closingDate: '2026-07-03', dueDate, status: 'open', ...o,
});
const buy = (accountId: string, amountCents: number, o: Partial<Transaction> = {}) => tx({ accountId, cardInvoiceId: accountId, amountCents, ...o });
const person = (o: Partial<OtherPerson> = {}): OtherPerson => ({ id: 'bia', walletId: 'w', name: 'Bia', since: '2026-06-01', openingCents: 0, archived: false, ...o });
const salary: Recurrence = {
  id: 'r', walletId: 'w', description: 'Salário', kind: 'income', amountCents: 500000, day: 15, frequency: 'monthly', startDate: '2026-07-01',
  active: true, autopay: false, variableAmount: false, shared: false, installmentsDone: 0, accountId: 'cc',
};
/** salário no dia 15: a fatura do cartão dela vence antes, a do nosso só depois */
const base = (o: Partial<FinanceData> = {}): FinanceData => ({
  accounts: [acc({ openingBalanceCents: 10000 }), acc({ id: 'dela', name: 'Cartão dela', kind: 'card', otherPersonId: 'bia' }), acc({ id: 'nosso', name: 'Nosso', kind: 'card' })],
  transactions: [
    tx({ id: 'pix', amountCents: 3000, date: '2026-06-18', otherPersonId: 'bia' }),
    buy('dela', 20000), buy('nosso', 9000, { otherPersonId: 'bia' }), buy('nosso', 1000),
  ],
  invoices: [inv('dela', '2026-07-10'), inv('nosso', '2026-07-20')], recurrences: [salary],
  categories: [], categoryBudgets: [], investments: [], members: [], periodLocks: [], otherPeople: [person()], today: '2026-06-30', ...o,
});
const owed = (d: FinanceData) => owedUntil(d, cashAhead(d));

describe('o que os outros devem até a próxima entrada', () => {
  it('conta o que já saiu e a fatura que vence antes; a que vence depois, não', () => {
    const d = base();
    expect(cashAhead(d).freeCents).toBe(10000 - 3000 - 20000);
    const o = owed(d);
    expect(o).toMatchObject({ untilISO: '2026-07-15', cents: 23000 });
    expect(o.people).toMatchObject([{ person: { id: 'bia' }, cents: 23000, laterCents: 9000 }]);
    // com a parte dela, sobra só o que é nosso
    expect(cashAhead(d).freeCents + o.cents).toBe(10000);
  });

  it('a fatura de depois, quando paga antes, já saiu da conta', () => {
    const d = base({ invoices: [inv('dela', '2026-07-10'), inv('nosso', '2026-07-20', { status: 'paid' })] });
    expect(owed(d).people).toMatchObject([{ cents: 32000, laterCents: 0 }]);
  });

  it('o que ela manda abate primeiro o que aperta agora', () => {
    const sent = (amountCents: number) => base({ transactions: [...base().transactions, tx({ kind: 'income', amountCents, date: '2026-06-25', otherPersonId: 'bia' })] });
    expect(owed(sent(5000)).people).toMatchObject([{ cents: 18000, laterCents: 9000 }]);
    expect(owed(sent(25000)).people).toMatchObject([{ cents: 0, laterCents: 7000 }]);
    // tudo pago, ou com dinheiro dela guardado: não há o que esperar
    expect(owed(sent(32000)).people).toEqual([]);
    expect(owed(sent(50000))).toMatchObject({ cents: 0, people: [] });
  });

  it('soma as pessoas, quem mais deve primeiro, sem descontar quem tem dinheiro guardado', () => {
    const people = [person({ id: 'ana', name: 'Ana', openingCents: -4000 }), person({ id: 'leo', name: 'Leo', openingCents: 9900 }), person()];
    const o = owed(base({ otherPeople: people }));
    expect(o.cents).toBe(27000);
    expect(o.people.map((p) => p.person.id)).toEqual(['bia', 'ana']);
  });
});
