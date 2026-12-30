import { describe, it, expect } from 'vitest';
import type { Category, Recurrence, Transaction } from '@/types';
import type { FinanceData } from '@/core';
import { advice, categoriesFor, looseSpending, placeKey, topPlaces } from '@/core';

let n = 0;
const cat = (id: string, name: string, o: Partial<Category> = {}): Category => ({ id, walletId: 'w', name, kind: 'expense', archived: false, ...o });
const rec = (o: Partial<Recurrence>): Recurrence => ({
  id: 'r', walletId: 'w', description: 'Aluguel', kind: 'expense', amountCents: 100000, categoryId: null, accountId: null, day: 5,
  frequency: 'monthly', startDate: '2026-01-01', endDate: null, active: true, autopay: false, variableAmount: false, shared: false,
  installmentsTotal: null, installmentsDone: 0, ...o,
});
const tx = (o: Partial<Transaction>): Transaction => {
  n += 1;
  return {
    id: `t${n}`, walletId: 'w', accountId: 'a', kind: 'expense', amountCents: 1000, date: '2026-06-10', refMonth: 6, refYear: 2026,
    status: 'cleared', description: 'Loja X', transferCredit: false, shared: false, source: 'import', splits: [], ...o,
  } as Transaction;
};
const cats = [cat('out', 'Outros'), cat('ali', 'Alimentação'), cat('sau', 'Saúde'), cat('com', 'Compras'), cat('ass', 'Assinaturas'), cat('sal', 'Salário', { kind: 'income' })];
const salary = rec({ id: 'sal', kind: 'income', description: 'Salário', amountCents: 1000000 });
const base = (o: Partial<FinanceData> = {}): FinanceData => ({
  transactions: [], accounts: [], categories: cats, categoryBudgets: [], recurrences: [salary], invoices: [],
  investments: [], members: [], periodLocks: [], today: '2026-06-10', ...o,
});
const kinds = (d: FinanceData) => advice(d).map((a) => a.kind);

describe('placeKey', () => {
  it('junta parcelas e números do mesmo lugar e não junta Pix que não diz pra quem foi', () => {
    expect(placeKey('PADARIA SOL 02/10')).toBe(placeKey('PADARIA SOL 03/10'));
    expect(placeKey('Transferência enviada|Ana Teste')).toBe(placeKey('Transferência enviada|ANA TESTE'));
    expect(placeKey('Transferência enviada pelo Pix')).toBeNull();
  });
});

describe('topPlaces', () => {
  it('soma por lugar; estorno abate sem contar como compra', () => {
    const list = [tx({ description: 'Bar Azul', amountCents: 5000 }), tx({ description: 'Bar Azul', amountCents: 3000 }), tx({ description: 'Bar Azul', amountCents: -1000 }), tx({ description: 'Feira', amountCents: 9000 })];
    expect(topPlaces(list).map((p) => [p.name, p.count, p.cents])).toEqual([['Feira', 1, 9000], ['Bar Azul', 2, 7000]]);
  });
});

describe('looseSpending', () => {
  it('traz o que caiu em Outros sozinho, junto por lugar, e a resposta alcança os outros meses', () => {
    const d = base({
      transactions: [
        tx({ id: 'a', description: 'Barbearia Azul', categoryId: 'out', amountCents: 6000 }),
        tx({ id: 'b', description: 'Barbearia Azul', categoryId: 'out', amountCents: 6000, date: '2026-05-10', refMonth: 5 }),
        tx({ id: 'c', description: 'Transferência enviada pelo Pix', categoryId: null, amountCents: 90000 }),
        tx({ id: 'd', description: 'Transferência enviada pelo Pix', categoryId: 'out', amountCents: 80000 }),
        tx({ description: 'Escolhido', categoryId: 'out', categoryChosen: true, amountCents: 5000 }),
        tx({ description: 'Conhecido', categoryId: 'com', amountCents: 5000 }),
        tx({ description: 'Conta fixa', categoryId: 'out', recurrenceId: 'r', amountCents: 5000 }),
        tx({ description: 'Centavos', categoryId: 'out', amountCents: 90 }),
      ],
    });
    const g = looseSpending(d, 5, 2026);
    expect(g.map((x) => x.ids)).toEqual([['c'], ['d'], ['a', 'b']]);
    expect(g[2]).toMatchObject({ cents: 6000, guess: 'sau' });
    expect(looseSpending({ ...d, periodLocks: [{ walletId: 'w', refMonth: 5, refYear: 2026 }] as FinanceData['periodLocks'] }, 5, 2026)[2].ids).toEqual(['a']);
  });

  it('o palpite é o que já foi escolhido nesse lugar, e vem na frente das opções', () => {
    const d = base({ transactions: [tx({ description: 'Ana Teste', categoryId: 'ali', categoryChosen: true, date: '2026-05-01', refMonth: 5 }), tx({ description: 'Ana Teste', categoryId: 'out', amountCents: 2000 }), tx({ categoryId: 'com' }), tx({ categoryId: 'com' })] });
    const [g] = looseSpending(d, 5, 2026);
    expect(g.guess).toBe('ali');
    const names = categoriesFor(d, g.guess).map((c) => c.id);
    expect(names.slice(0, 2)).toEqual(['ali', 'com']);
    expect(names[names.length - 1]).toBe('out');
  });
});

describe('advice', () => {
  it('com tudo dentro do plano, só lembra de guardar', () => {
    expect(kinds(base({ transactions: [tx({ amountCents: 20000, categoryId: 'com', categoryChosen: true })] }))).toEqual(['save']);
  });

  it('avisa quando as contas fixas passam da metade das entradas fixas', () => {
    const a = advice(base({ recurrences: [salary, rec({ amountCents: 620000 })] }));
    expect(a[0]).toMatchObject({ kind: 'bills' });
    expect(a[0].title).toContain('1.200,00');
    expect(a[0].text).toContain('Aluguel');
  });

  it('empréstimo quitado explica o mês, em vez de virar algo a renegociar', () => {
    const loan = rec({ id: 'emp', description: 'Empréstimo', amountCents: 200000, installmentsTotal: 2, installmentsDone: 1, startDate: '2026-12-01' });
    const pay = tx({ amountCents: 200000, recurrenceId: 'emp', occMonth: 12, occYear: 2026 });
    const bills = (rentCents: number) => advice(base({ recurrences: [salary, rec({ amountCents: rentCents }), loan], transactions: [pay] })).find((x) => x.kind === 'bills')?.text;
    expect(bills(400000)).toContain('Empréstimo: R$');
    expect(bills(400000)).toContain('para quitar');
    expect(bills(620000)).toContain('Aluguel');
    expect(bills(620000)).not.toContain('Empréstimo');
  });

  it('diz o dia em que o dinheiro do dia a dia acaba, sem contar parcela antiga como ritmo', () => {
    const a = advice(base({ transactions: [tx({ amountCents: 200000, categoryId: 'com' })] })).find((x) => x.kind === 'pace');
    expect(a?.title).toContain('dia 15'); // R$ 200 por dia, sobram R$ 1.000
    const parcel = tx({ amountCents: 200000, categoryId: 'com', installmentNo: 3, installmentOf: 10 });
    expect(kinds(base({ transactions: [parcel] }))).not.toContain('pace');
  });

  it('no fim do mês mostra quanto do próximo já está comprometido', () => {
    const d = base({ today: '2026-06-25', transactions: [tx({ amountCents: 260000, refMonth: 7, date: '2026-07-01', categoryId: 'com' })] });
    expect(advice(d)[0]).toMatchObject({ kind: 'next', title: expect.stringContaining('julho cabem só mais') });
    expect(kinds({ ...d, today: '2026-06-10' })).not.toContain('next');
  });

  it('sem dinheiro para gastar, aponta as maiores categorias e o lugar que mais pesou, mas não Outros', () => {
    const month = (categoryId: string, amountCents: number) => tx({ categoryId, amountCents, description: 'Loja Grande' });
    const d = base({ transactions: [month('com', 290000), month('out', 90000)] });
    const list = advice(d).filter((x) => x.kind === 'category');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ category: { id: 'com' }, title: expect.stringContaining('2.900,00'), text: expect.stringContaining('Loja Grande') });
    expect(kinds(base({ transactions: [month('com', 90000)] }))).not.toContain('category');
  });

  it('junta compras pequenas e repetidas do mesmo lugar', () => {
    const d = base({ transactions: Array.from({ length: 5 }, () => tx({ description: 'Lanches Já', categoryId: 'ali', amountCents: 4000 })) });
    expect(advice(d).find((x) => x.kind === 'place')).toMatchObject({ place: 'Lanches Já', title: expect.stringContaining('5 compras') });
  });

  it('soma as assinaturas e percebe a conta que subiu', () => {
    const bill = (refMonth: number, amountCents: number) => tx({ description: 'Luz', recurrenceId: 'luz', occMonth: refMonth, occYear: 2026, refMonth, date: `2026-0${refMonth}-05`, amountCents, categoryId: 'com' });
    const d = base({
      recurrences: [salary, rec({ id: 'luz', description: 'Luz', amountCents: 20000 })],
      transactions: [bill(4, 20000), bill(5, 20000), bill(6, 26000), ...['Filmes', 'Música', 'Nuvem'].map((description) => tx({ description, categoryId: 'ass', amountCents: 3000 }))],
    });
    expect(advice(d).find((x) => x.kind === 'subscriptions')?.text).toContain('1.080,00');
    expect(advice(d).find((x) => x.kind === 'raise')?.title).toContain('60,00');
  });

  it('resgate de investimento não aumenta o que falta guardar', () => {
    const d = base({ transactions: [tx({ kind: 'transfer', investMove: true, transferCredit: true, amountCents: 50000 })] });
    expect(advice(d).find((a) => a.kind === 'save')?.title).toContain('2.000,00');
  });

  it('meta cumprida vira boa notícia; dia a dia estourado não pede pra guardar', () => {
    expect(kinds(base({ transactions: [tx({ kind: 'transfer', investMove: true, amountCents: 200000 })] }))).toEqual(['saved']);
    expect(kinds(base({ transactions: [tx({ amountCents: 400000, categoryId: 'com', categoryChosen: true })] }))).not.toContain('save');
  });
});
