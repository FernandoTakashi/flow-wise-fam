import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/types';
import { cumulativeSpend, spendFilter } from '@/core';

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

describe('cumulativeSpend', () => {
  const buy = (date: string, amountCents: number) => ({ date, amountCents });

  it('compra anterior ao período entra no 1º dia; o fim bate com o total', () => {
    const r = cumulativeSpend([buy('2026-11-28', 1000), buy('2026-12-02', 500)], '2026-12-01', '2026-12-03');
    expect(r).toEqual([
      { dayISO: '2026-12-01', totalCents: 1000 },
      { dayISO: '2026-12-02', totalCents: 1500 },
      { dayISO: '2026-12-03', totalCents: 1500 },
    ]);
  });
  it('parcela com data depois do fim estende o gráfico, virando o ano', () => {
    const r = cumulativeSpend([buy('2027-01-01', 700)], '2026-12-30', '2026-12-30');
    expect(r.map((x) => x.dayISO)).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(r[r.length - 1].totalCents).toBe(700);
  });
});
