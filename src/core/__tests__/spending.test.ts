import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/types';
import { spendFilter } from '@/core';

const tx = (o: Partial<Transaction>) => ({ kind: 'expense', status: 'cleared', accountId: 'card', ...o }) as Transaction;

describe('spendFilter', () => {
  const counts = spendFilter([{ id: 'card', kind: 'card' }, { id: 'cc', kind: 'checking' }]);

  it('no cartão conta também a parcela ainda não confirmada', () => {
    expect(counts(tx({}))).toBe(true);
    expect(counts(tx({ status: 'pending' }))).toBe(true);
  });
  it('fora do cartão só conta o realizado', () => {
    expect(counts(tx({ accountId: 'cc' }))).toBe(true);
    expect(counts(tx({ accountId: 'cc', status: 'pending' }))).toBe(false);
  });
  it('estorno e pagamento de fatura não são gasto', () => {
    expect(counts(tx({ kind: 'income' }))).toBe(false);
    expect(counts(tx({ kind: 'transfer' }))).toBe(false);
  });
});
