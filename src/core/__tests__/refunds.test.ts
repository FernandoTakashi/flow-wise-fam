import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/types';
import { isCancelled, linkRefunds, netOfRefunds, spendTx, topPlaces } from '@/core';

const accounts = [{ id: 'k', kind: 'card' as const }, { id: 'k2', kind: 'card' as const }, { id: 'cc', kind: 'checking' as const }];
const tx = (id: string, o: Partial<Transaction>): Transaction => ({
  id, walletId: 'w', accountId: 'k', kind: 'expense', amountCents: 10000, date: '2026-06-10', refMonth: 6, refYear: 2026, status: 'cleared',
  description: 'Hotel Exemplo', categoryId: 'laz', shared: false, source: 'import', splits: [], ...o,
});
const back = (id: string, o: Partial<Transaction> = {}) => tx(id, { kind: 'income', description: 'CANCELAMENTO DE COMPRA - Hotel Exemplo', categoryId: 'out', ...o });
const link = (list: Transaction[]) => new Map(linkRefunds(list, accounts).map((t) => [t.id, t]));

describe('linkRefunds', () => {
  it('a devolução encontra a compra, no mesmo dia ou em outra fatura, e segue a categoria dela', () => {
    const m = link([back('r', { date: '2026-07-02', refMonth: 7 }), tx('c', {})]);
    expect(m.get('r')).toMatchObject({ refundOf: 'c', categoryId: 'laz', refMonth: 7 });
    expect(isCancelled(m.get('c')!)).toBe(true);
    expect(link([tx('c', {}), back('r')]).get('r')!.refundOf).toBe('c');
  });
  it('categoria escolhida na devolução fica', () => {
    expect(link([tx('c', {}), back('r', { categoryChosen: true })]).get('r')!.categoryId).toBe('out');
  });
  it('devolução em parte cabe na compra, e duas não passam do valor dela', () => {
    const m = link([tx('c', {}), back('r1', { description: 'CANCELAMENTO PARCIAL DE COMPRA - Hotel Exemplo', amountCents: 6000 }), back('r2', { amountCents: 6000 })]);
    expect(m.get('c')!.refundedCents).toBe(6000);
    expect(isCancelled(m.get('c')!)).toBe(false);
    expect(m.get('r2')!.refundOf).toBeUndefined();
  });
  it('com duas compras no lugar, prefere a do mesmo valor', () => {
    expect(link([tx('a', { amountCents: 5000 }), tx('b', { amountCents: 9000, date: '2026-06-12' }), back('r', { amountCents: 5000, date: '2026-06-15' })]).get('r')!.refundOf).toBe('a');
  });
  it('sem o nome da loja, só com o mesmo valor e uma loja possível', () => {
    const r = back('r', { description: 'Estorno de compra' });
    expect(link([tx('c', {}), r]).get('r')!.refundOf).toBe('c');
    expect(link([tx('c', { amountCents: 10001 }), r]).get('r')!.refundOf).toBeUndefined();
    expect(link([tx('c', {}), tx('d', { description: 'Outra Loja' }), r]).get('r')!.refundOf).toBeUndefined();
  });
  it('não liga compra de outro cartão, compra posterior nem desconto do banco', () => {
    expect(link([tx('c', { accountId: 'k2' }), back('r')]).get('r')!.refundOf).toBeUndefined();
    expect(link([tx('c', { date: '2026-06-11' }), back('r')]).get('r')!.refundOf).toBeUndefined();
    for (const description of ['Desconto em Fatura', 'Estorno de Juros de Mora']) expect(link([tx('c', {}), back('r', { description })]).get('r')!.refundOf).toBeUndefined();
  });
  it('de quem é a compra vale para a devolução', () => {
    expect(link([tx('c', { otherPersonId: 'bia' }), back('r')]).get('r')!.otherPersonId).toBe('bia');
  });
});

it('compra cancelada some dos lugares que mais pesaram; o gasto do mês não muda', () => {
  const spend = spendTx(linkRefunds([tx('c', {}), back('r', { refMonth: 7 }), tx('d', { description: 'Cinema', amountCents: 4000 })], accounts), accounts);
  expect(topPlaces(netOfRefunds(spend.filter((t) => t.refMonth === 6))).map((p) => p.name)).toEqual(['Cinema']);
  expect(spend.filter((t) => t.refMonth === 6).reduce((s, t) => s + t.amountCents, 0)).toBe(14000);
});
