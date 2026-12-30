import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/types';
import { spreadMarks, topPlaces, txName } from '@/core';
import { missingCarCategories } from '@/lib/carCategories';

const tx = (o: Partial<Transaction>): Transaction => ({
  id: Math.random().toString(36).slice(2), walletId: 'w', accountId: 'k', kind: 'expense', amountCents: 1000, date: '2026-06-15',
  refMonth: 6, refYear: 2026, status: 'cleared', description: 'LOJA X', shared: false, source: 'import', splits: [], ...o,
});

describe('nome do gasto', () => {
  it('vale o que a pessoa deu; vazio volta ao do banco', () => {
    expect(txName(tx({ note: 'Presente da Ana' }))).toBe('Presente da Ana');
    expect(txName(tx({ note: '  ' }))).toBe('Loja X');
    // observação antiga de lançamento feito à mão não é nome
    expect(txName(tx({ source: 'telegram', note: 'qualquer' }))).toBe('Loja X');
  });
  it('a parcela que chega depois já vem com o nome, e outra compra não', () => {
    const p = (no: number, refMonth: number, o: Partial<Transaction> = {}) => tx({ description: `SOFA 0${no}/03`, installmentNo: no, installmentOf: 3, refMonth, date: `2026-0${refMonth}-10`, ...o });
    const out = spreadMarks([p(1, 6, { note: 'Sofá da sala' }), p(2, 7), p(1, 8), tx({})]);
    expect(out.map(txName)).toEqual(['Sofá da sala', 'Sofá da sala', 'Sofa', 'Loja X']);
  });
  it('renomeado sai do grupo do lugar', () => {
    const list = [tx({ id: 'a' }), tx({ id: 'b' }), tx({ id: 'c', note: 'Presente' })];
    expect(topPlaces(list).map((p) => [p.name, p.cents])).toEqual([['Loja X', 2000], ['Presente', 1000]]);
  });
});

describe('separar o carro', () => {
  const c = (name: string, archived = false) => ({ name, kind: 'expense' as const, archived });
  it('oferece só o que falta, e só pra quem tem Transporte', () => {
    expect(missingCarCategories([c('Transporte')])).toEqual(['Combustível', 'Estacionamento', 'Uber', 'Financiamento do carro']);
    expect(missingCarCategories([c('Transporte'), c('Estacionamentos'), c('Uber', true)])).toEqual(['Combustível', 'Financiamento do carro']);
    expect(missingCarCategories([c('Lazer')])).toEqual([]);
  });
});
