import { describe, expect, it } from 'vitest';
import type { CashAhead, CashEvent } from '@/core';
import { balanceCurve, balancePoints } from '../balanceCurve';

const ev = (dateISO: string, cents: number, late = false): CashEvent =>
  ({ key: dateISO + cents, source: 'fixo', id: 'r', month: 0, year: 2027, label: 'Conta', dateISO, cents, late });
const ahead = (events: CashEvent[], next: CashEvent | null, startCents = 1000): CashAhead =>
  ({ freeCents: 0, startCents, heldCents: 0, events, next, later: [] });

describe('balancePoints', () => {
  it('junta o que cai no mesmo dia e pesa a conta atrasada hoje', () => {
    const p = balancePoints(ahead([ev('2026-12-05', -100, true), ev('2026-12-29', -50), ev('2027-01-06', -900), ev('2027-01-06', -100)], ev('2027-01-15', 500)), '2026-12-29');
    expect(p.map((x) => [x.at, x.cents, x.events.length, x.kind])).toEqual([
      [0, 1000, 0, 'step'], [1, 850, 2, 'step'], [9, -150, 2, 'tight'], [18, 350, 1, 'in'],
    ]);
  });

  it('conta e entrada no mesmo dia viram dois pontos, a conta antes', () => {
    const p = balancePoints(ahead([ev('2027-01-15', -300)], ev('2027-01-15', 500)), '2026-12-29');
    expect(p.map((x) => [x.at, x.cents])).toEqual([[0, 1000], [18, 700], [19, 1200]]);
  });

  it('sem nada previsto sobra só o agora', () => {
    expect(balancePoints(ahead([], null), '2026-12-29')).toHaveLength(1);
  });
});

describe('balanceCurve', () => {
  it('fica reta até perto do dia e termina exatamente no valor', () => {
    expect(balanceCurve([{ x: 0, y: 10 }, { x: 100, y: 50 }], 20)).toBe('M0 10H80C90 10 90 50 100 50');
  });

  it('contas em dias próximos não fazem a curva voltar', () => {
    expect(balanceCurve([{ x: 0, y: 10 }, { x: 10, y: 50 }], 20)).toBe('M0 10C5 10 5 50 10 50');
  });
});
