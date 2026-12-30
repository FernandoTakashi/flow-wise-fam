import { describe, expect, it } from 'vitest';
import { isPeriodLocked } from '@/core';
import type { Transaction } from '@/types';
import { olderCarSpending } from '../carCategories';

const cat = (id: string, name: string) => ({ id, name, kind: 'expense' as const, archived: false });
const tx = (id: string, categoryId: string, x: Partial<Transaction> = {}) => ({
  id, categoryId, description: 'UBER *TRIP', source: 'import', kind: 'expense', refMonth: 2, refYear: 2026, date: '2026-02-10', ...x,
}) as Transaction;

describe('gastos antigos do carro', () => {
  const cats = [cat('g', 'Transporte'), cat('u', 'Uber')];
  const locked = (m: number, y: number) => isPeriodLocked([{ refMonth: 1, refYear: 2026 }] as never, m, y);
  it('conta só o que dá para mover: mês fechado, conta fixa e outro lugar ficam', () => {
    const list = [tx('novo', 'u', { refMonth: 12 }), tx('a', 'g'), tx('fechado', 'g', { refMonth: 1 }), tx('fixo', 'g', { recurrenceId: 'r' }), tx('outro', 'g', { description: 'VIACAO AZUL' })];
    expect(olderCarSpending(cats, list, locked)).toBe(1);
  });
  it('lugar que a pessoa decidiu deixar em Transporte não volta a ser oferecido', () => {
    expect(olderCarSpending(cats, [tx('novo', 'u'), tx('a', 'g'), tx('b', 'g', { categoryChosen: true })], locked)).toBe(0);
  });
  it('sem as categorias do carro não oferece nada', () => {
    expect(olderCarSpending([cats[0]], [tx('a', 'g')], locked)).toBe(0);
  });
});
