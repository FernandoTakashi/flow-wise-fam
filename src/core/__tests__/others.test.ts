import { describe, expect, it } from 'vitest';
import type { Account, CardInvoice, OtherPerson, Recurrence, Transaction } from '@/types';
import {
  allTheirs, cashAhead, computeBudget, countEarlier, invoiceShare, computeInvoiceView, monthSummary, othersBalances, projection, recurrenceOccurrences, spendTx, spreadMarks, theirPart, whoOf,
  type FinanceData,
} from '@/core';

const acc = (o: Partial<Account>): Account => ({ id: 'cc', walletId: 'w', name: 'Conta', kind: 'checking', openingBalanceCents: 0, archived: false, ...o });
const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'cc', kind: 'expense', amountCents: 0, date: '2026-06-15',
  refMonth: 6, refYear: 2026, status: 'cleared', description: 'Loja', shared: false, source: 'import', splits: [], ...o,
});
const inv = (accountId: string, refMonth: number, o: Partial<CardInvoice> = {}): CardInvoice => ({
  id: `${accountId}${refMonth}`, walletId: 'w', accountId, refMonth, refYear: 2026,
  closingDate: `2026-${String(refMonth + 1).padStart(2, '0')}-03`, dueDate: `2026-${String(refMonth + 1).padStart(2, '0')}-10`, status: 'open', ...o,
});
const onCard = (accountId: string, refMonth: number, o: Partial<Transaction>) => tx({ accountId, refMonth, cardInvoiceId: `${accountId}${refMonth}`, ...o });
const bia = (o: Partial<OtherPerson> = {}): OtherPerson => ({ id: 'bia', walletId: 'w', name: 'Bia', since: '2026-06-01', openingCents: 0, archived: false, ...o });
const rec = (o: Partial<Recurrence>): Recurrence => ({
  id: 'r', walletId: 'w', description: 'Aula', kind: 'income', amountCents: 30000, day: 5, frequency: 'monthly', startDate: '2026-06-01',
  active: true, autopay: false, variableAmount: false, shared: false, installmentsDone: 0, ...o,
});
const base = (o: Partial<FinanceData>): FinanceData => ({
  transactions: [], accounts: [acc({ openingBalanceCents: 500000 }), acc({ id: 'dela', kind: 'card', name: 'Dela', closingDay: 3, dueDay: 10, otherPersonId: 'bia' }), acc({ id: 'meu', kind: 'card', name: 'Meu', closingDay: 3, dueDay: 10 })],
  categories: [], categoryBudgets: [], recurrences: [], invoices: [inv('dela', 6), inv('meu', 6), inv('dela', 7), inv('meu', 7)],
  investments: [], members: [], periodLocks: [], otherPeople: [bia()], today: '2026-06-20', ...o,
});

describe('theirPart', () => {
  const part = theirPart([{ id: 'dela', otherPersonId: 'bia' }, { id: 'cc' }]);
  it('a marca do lançamento vale mais que a do cartão, e zero é nosso', () => {
    expect(part(tx({ accountId: 'dela', amountCents: 100 }))).toEqual({ personId: 'bia', cents: 100 });
    expect(part(tx({ accountId: 'dela', amountCents: 100, otherCents: 0 }))).toBeNull();
    expect(part(tx({ accountId: 'dela', amountCents: 100, otherPersonId: 'ana' }))).toEqual({ personId: 'ana', cents: 100 });
    expect(part(tx({ amountCents: 100, otherPersonId: 'ana', otherCents: 30 }))).toEqual({ personId: 'ana', cents: 30 });
    expect(part(tx({ amountCents: 100 }))).toBeNull();
    expect(part(tx({ accountId: 'dela', kind: 'transfer', amountCents: 100 }))).toBeNull();
  });
});

describe('renda e gasto só com o que é nosso', () => {
  const d = base({
    transactions: [
      tx({ kind: 'income', amountCents: 800000 }),
      tx({ kind: 'income', amountCents: 155000, otherPersonId: 'bia', otherCents: 125000 }),
      tx({ amountCents: 20000 }), tx({ amountCents: 9000, otherPersonId: 'bia' }),
      onCard('dela', 6, { amountCents: 125000 }), onCard('dela', 6, { amountCents: 7000, otherCents: 0 }),
      onCard('meu', 6, { amountCents: 30000 }), onCard('meu', 6, { amountCents: 5000, otherPersonId: 'bia' }),
    ],
  });
  it('orçamento e mês batem entre si', () => {
    const b = computeBudget(d, 5, 2026);
    const s = monthSummary(d, 5, 2026);
    expect(b.incomeCents).toBe(830000);
    expect(b.everydayCents).toBe(20000 + 7000 + 30000);
    expect(s.incomeRealizedCents).toBe(830000);
    expect(s.expenseRealizedCents + s.pendingExpenseCents).toBe(57000);
    expect(s.othersPendingCents).toBe(130000);
  });
  it('a parcela que ainda vem, de compra de outra pessoa, não entra no nosso dia a dia', () => {
    const parcel = (o: Partial<Transaction>) => base({ transactions: [onCard('meu', 6, { amountCents: 35000, installmentNo: 2, installmentOf: 10, ...o })] });
    expect(computeBudget(parcel({}), 6, 2026).everydayCents).toBe(35000);
    expect(computeBudget(parcel({ otherPersonId: 'bia' }), 6, 2026).everydayCents).toBe(0);
    expect(computeBudget(parcel({ otherPersonId: 'bia', otherCents: 10000 }), 6, 2026).everydayCents).toBe(25000);
  });
  it('a parte que sobra não carrega mais a marca', () => {
    const part = theirPart(d.accounts);
    expect(spendTx(d.transactions, d.accounts).every((t) => part(t) === null)).toBe(true);
  });
  it('quem gastou é a pessoa de fora só quando tudo é dela', () => {
    const who = whoOf(d.accounts);
    expect(who(d.transactions[4])).toBe('other:bia');
    expect(who(d.transactions[1])).toBe('none');
  });
  it('sem ninguém marcado nada muda', () => {
    const plain = base({ accounts: [acc({}), acc({ id: 'meu', kind: 'card', closingDay: 3, dueDay: 10 })], otherPeople: [], transactions: [onCard('meu', 6, { amountCents: 30000 })] });
    expect(monthSummary(plain, 5, 2026)).toMatchObject({ pendingExpenseCents: 30000, othersPendingCents: 0 });
  });
});

describe('othersBalances', () => {
  const cents = (d: FinanceData) => othersBalances(d)[0].cents;

  it('a fatura vira dívida e o Pix quita; parcela de fatura futura ainda não conta', () => {
    const card = [onCard('dela', 6, { amountCents: 125000 }), onCard('dela', 7, { amountCents: 11000, installmentNo: 2, installmentOf: 3 })];
    expect(cents(base({ transactions: card }))).toBe(-125000);
    expect(cents(base({ transactions: [...card, tx({ kind: 'income', amountCents: 155000, otherPersonId: 'bia', otherCents: 125000 })] }))).toBe(0);
  });
  it('guarda o que entrou e desconta o que saiu; previsto e futuro não contam', () => {
    const d = base({
      transactions: [
        tx({ kind: 'income', amountCents: 100000, otherPersonId: 'bia' }), tx({ amountCents: 40000, otherPersonId: 'bia' }),
        tx({ amountCents: 1000, otherPersonId: 'bia', status: 'pending' }), tx({ amountCents: 1000, otherPersonId: 'bia', date: '2026-06-25' }),
      ],
    });
    expect(cents(d)).toBe(60000);
  });
  it('compra dela no nosso cartão é dívida, e a devolução abate', () => {
    const d = base({ transactions: [onCard('meu', 6, { amountCents: 8000, otherPersonId: 'bia' }), onCard('meu', 6, { kind: 'income', amountCents: 3000, otherPersonId: 'bia' })] });
    expect(cents(d)).toBe(-5000);
  });
  it('no nosso cartão vale o vencimento da fatura, não o dia da compra', () => {
    const buy = onCard('meu', 6, { amountCents: 8000, date: '2026-06-02', otherPersonId: 'bia' });
    expect(cents(base({ otherPeople: [bia({ since: '2026-06-16' })], transactions: [buy] }))).toBe(-8000);
    expect(cents(base({ otherPeople: [bia({ since: '2026-07-11' })], transactions: [buy] }))).toBe(0);
  });
  it('parcela dela que o banco ainda não listou já conta, uma por fatura', () => {
    const old = onCard('meu', 5, { amountCents: 5000, otherPersonId: 'bia', installmentNo: 2, installmentOf: 6, date: '2026-05-20' });
    const d = base({ otherPeople: [bia({ since: '2026-06-16' })], transactions: [old], invoices: [inv('meu', 5, { status: 'paid', bankTotalCents: 5000 }), inv('meu', 6), inv('meu', 7)] });
    expect(cents(d)).toBe(-5000);
    expect(othersBalances(d)[0].entries[0].tx?.installmentNo).toBe(3);
    expect(invoiceShare(d, 'meu', computeInvoiceView(d, 'meu', 5, 2026)).theirCents).toBe(5000);
  });
  it('compra nossa no cartão dela não é dívida, e estorno diminui a fatura', () => {
    const d = base({ transactions: [onCard('dela', 6, { amountCents: 50000 }), onCard('dela', 6, { amountCents: 20000, otherCents: 0 }), onCard('dela', 6, { kind: 'income', amountCents: 4000 })] });
    expect(cents(d)).toBe(-46000);
  });
  it('o que o banco cobra sem detalhar no cartão dela também é dela', () => {
    const d = base({ transactions: [onCard('dela', 6, { amountCents: 50000 })], invoices: [inv('dela', 6, { bankTotalCents: 62000 })] });
    expect(cents(d)).toBe(-62000);
    expect(invoiceShare(d, 'dela', computeInvoiceView(d, 'dela', 5, 2026)).theirCents).toBe(62000);
  });
  it('conta do dia combinado em diante; antes disso só sai dos nossos números', () => {
    const d = base({
      otherPeople: [bia({ since: '2026-06-16' })], invoices: [inv('dela', 5, { status: 'paid', bankTotalCents: 90000 }), inv('dela', 6)],
      transactions: [tx({ kind: 'income', amountCents: 90000, date: '2026-06-09', otherPersonId: 'bia' }), onCard('dela', 6, { amountCents: 30000 })],
    });
    expect(cents(d)).toBe(-30000);
    expect(computeBudget(d, 5, 2026).incomeCents).toBe(0);
  });
  it('começa pelo saldo que já existia, guardado ou devido', () => {
    const card = [onCard('dela', 6, { amountCents: 125000 })];
    expect(cents(base({ otherPeople: [bia({ openingCents: 20000 })] }))).toBe(20000);
    expect(cents(base({ otherPeople: [bia({ openingCents: 20000 })], transactions: card }))).toBe(-105000);
    expect(cents(base({ otherPeople: [bia({ openingCents: -5000 })], transactions: card }))).toBe(-130000);
    expect(othersBalances(base({ otherPeople: [bia({ openingCents: 20000 })], transactions: card }))[0].entries.map((e) => e.kind)).toEqual(['invoice', 'opening']);
  });
  it('conta encerrada não aparece', () => {
    expect(othersBalances(base({ otherPeople: [bia({ archived: true })] }))).toEqual([]);
  });
});

describe('dinheiro previsto', () => {
  it('o guardado sai do livre e a fatura dela continua saindo da conta', () => {
    const d = base({
      transactions: [tx({ kind: 'income', amountCents: 100000, otherPersonId: 'ana' }), onCard('dela', 6, { amountCents: 125000 })],
      otherPeople: [bia(), bia({ id: 'ana', name: 'Ana' })],
    });
    const a = cashAhead(d);
    expect(a.heldCents).toBe(100000);
    expect(a.startCents).toBe(500000);
    expect(a.freeCents).toBe(375000);
  });
  it('na projeção a fatura dela tira do saldo sem virar gasto nosso', () => {
    const d = base({ transactions: [onCard('dela', 6, { amountCents: 125000 }), onCard('dela', 7, { amountCents: 11000, installmentNo: 2, installmentOf: 2 })] });
    const [now, next] = projection(d, 1);
    expect(now).toMatchObject({ expenseCents: 0, cashCents: 375000 });
    expect(next).toMatchObject({ expenseCents: 0, cashCents: 364000 });
  });
});

it('a entrada fixa recebida junto com dinheiro dela vale só a nossa parte', () => {
  const d = base({ recurrences: [rec({})], transactions: [tx({ kind: 'income', amountCents: 155000, otherPersonId: 'bia', otherCents: 125000, recurrenceId: 'r', occMonth: 6, occYear: 2026 })] });
  expect(recurrenceOccurrences(d, 5, 2026)[0]).toMatchObject({ status: 'paid', amountCents: 30000 });
  expect(computeBudget(d, 5, 2026).incomeCents).toBe(30000);
});

it('entrada fixa que era toda dela não volta como prevista', () => {
  const d = base({ recurrences: [rec({})], transactions: [tx({ kind: 'income', amountCents: 30000, otherPersonId: 'bia', recurrenceId: 'r', occMonth: 6, occYear: 2026 })] });
  expect(computeBudget(d, 5, 2026).incomeCents).toBe(0);
});

it('parcela que chega depois herda a marca da compra, e só da mesma compra', () => {
  const p = (no: number, refMonth: number, o: Partial<Transaction> = {}) => onCard('meu', refMonth, { id: `p${no}-${refMonth}`, description: `SOFA 0${no}/05`, installmentNo: no, installmentOf: 5, amountCents: 1000, ...o });
  const people = (list: Transaction[]) => spreadMarks(list).map((t) => t.otherPersonId ?? null);
  expect(people([p(1, 5, { otherPersonId: 'bia' }), p(2, 6), p(1, 6), p(3, 7)])).toEqual(['bia', 'bia', null, 'bia']);
  // de volta para nós na parcela mais nova
  expect(people([p(3, 7), p(2, 6, { otherCents: 0 }), p(1, 5, { otherPersonId: 'bia' })])).toEqual([null, null, 'bia']);
});

describe('débito de antes do começo da conta', () => {
  const d = base({
    otherPeople: [bia({ since: '2026-06-15', openingCents: 31000 })],
    transactions: [
      tx({ id: 'pix', amountCents: 8200, date: '2026-06-14', otherPersonId: 'bia' }), tx({ id: 'trem', amountCents: 610, date: '2026-06-14', otherPersonId: 'bia' }),
      tx({ id: 'antigo', amountCents: 610, date: '2026-06-05', otherPersonId: 'bia' }), tx({ id: 'outro', amountCents: 16300, date: '2026-06-02', otherPersonId: 'bia' }),
      tx({ id: 'novo', amountCents: 1000, date: '2026-06-16', otherPersonId: 'bia' }),
    ],
  });
  const [b] = othersBalances(d);
  it('aparece separado e fora do saldo', () => {
    expect(b.before.map((e) => e.key)).toEqual(['pix', 'trem', 'antigo', 'outro']);
    expect(b.cents).toBe(31000 - 1000);
  });
  it('contar muda o saldo só pelo que foi escolhido', () => {
    const patch = countEarlier(d, 'bia', ['trem', 'antigo'])!;
    expect(patch).toEqual({ since: '2026-06-05', openingCents: 31000 + 8200 });
    const [after] = othersBalances({ ...d, otherPeople: [bia(patch)] });
    expect(after.cents).toBe(b.cents - 1220);
    expect(after.before.map((e) => e.key)).toEqual(['outro']);
    expect(countEarlier(d, 'bia', ['novo'])).toBeNull();
  });
  it('fatura que venceu no meio não entra de carona', () => {
    const with5 = { ...d, invoices: [...d.invoices, inv('dela', 5)], transactions: [...d.transactions, onCard('dela', 5, { amountCents: 90000 })] };
    const [before] = othersBalances(with5);
    const [after] = othersBalances({ ...with5, otherPeople: [bia(countEarlier(with5, 'bia', ['antigo'])!)] });
    expect(after.cents).toBe(before.cents - 610);
  });
  it('só o que é todo dela perde a categoria', () => {
    const whole = allTheirs(d.accounts);
    expect(whole(tx({ amountCents: 100, otherPersonId: 'bia' }))).toBe(true);
    expect(whole(tx({ amountCents: 100, otherPersonId: 'bia', otherCents: 40 }))).toBe(false);
    expect(whole(tx({ accountId: 'dela', amountCents: 100 }))).toBe(true);
    expect(whole(tx({ accountId: 'dela', amountCents: 100, otherCents: 0 }))).toBe(false);
    expect(whole(tx({ amountCents: 100 }))).toBe(false);
  });
});
