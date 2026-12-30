import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/types';
import { dayTitle, flowOf, isStatementRow, matches, toCsv } from '@/lib/statement';

const tx = (o: Partial<Transaction>) => ({ id: 't', accountId: 'conta', kind: 'expense', transferCredit: false, ...o }) as Transaction;
const cards = new Set(['cartao']);

describe('extrato', () => {
  it('transferência entre contas da casa aparece uma vez só', () => {
    const credit = tx({ kind: 'transfer', transferCredit: true, transferPeerId: 'x' });
    expect(isStatementRow(tx({ kind: 'transfer', transferPeerId: 'y' }), cards, '')).toBe(true);
    expect(isStatementRow(credit, cards, '')).toBe(false);
    expect(isStatementRow(credit, cards, 'conta')).toBe(true);
  });

  it('resgate de investimento não tem par e aparece; pagamento recebido no cartão não', () => {
    expect(isStatementRow(tx({ kind: 'transfer', transferCredit: true }), cards, '')).toBe(true);
    expect(isStatementRow(tx({ kind: 'transfer', transferCredit: true, accountId: 'cartao' }), cards, '')).toBe(false);
  });

  it('crédito no cartão é estorno, não entrada', () => {
    expect(flowOf(tx({ kind: 'income' }), cards)).toBe('in');
    expect(flowOf(tx({ kind: 'income', accountId: 'cartao' }), cards)).toBe('refund');
  });

  it('nome do dia', () => {
    expect(dayTitle('2026-12-29', '2026-12-29')).toBe('Hoje');
    expect(dayTitle('2026-12-28', '2026-12-29')).toBe('Ontem, 28 dez');
    expect(dayTitle('2026-12-26', '2026-12-29')).toBe('Sábado, 26 dez');
    expect(dayTitle('2025-12-26', '2026-12-29')).toBe('26 dez 2025');
  });

  it('busca por texto sem acento e por valor', () => {
    expect(matches('farmacia', ['Farmácia Vida'], 100)).toBe(true);
    expect(matches('184,30', ['Mercado'], 18430)).toBe(true);
    expect(matches('R$ 1.184', ['Mercado'], 118430)).toBe(true);
    expect(matches('84', ['Mercado'], 18430)).toBe(false);
  });

  it('planilha não deixa a descrição virar fórmula nem quebrar a coluna', () => {
    expect(toCsv(['A'], [['=1+1'], ['a;"b"']])).toBe('\ufeff"A"\n"\'=1+1"\n"a;""b"""');
  });
});
