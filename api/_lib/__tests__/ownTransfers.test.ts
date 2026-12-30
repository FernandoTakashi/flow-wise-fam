import { describe, expect, it } from 'vitest';
import { pairOwnTransfers, type MoneyMove } from '../ownTransfers.js';

const move = (id: string, incoming: boolean, description: string, o: Partial<MoneyMove> = {}): MoneyMove => ({
  id, incoming, description, accountId: incoming ? 'b' : 'a', date: '2026-10-05', amountCents: 12345, ownerName: incoming ? 'Beltrana Teste' : 'Fulano Teste', ...o,
});

describe('transferência entre contas da carteira', () => {
  it('casa quando um lado cita o dono da outra conta', () => {
    expect(pairOwnTransfers([move('o', false, 'Pix enviado Beltrana Teste'), move('i', true, 'Pix recebido')]).size).toBe(2);
  });
  it('sem nome nos dois lados, casa pelo valor no mesmo dia ou no seguinte', () => {
    const out = move('o', false, 'Transferência enviada pelo Pix');
    expect(pairOwnTransfers([out, move('i', true, 'Transferência recebida', { date: '2026-10-06' })]).size).toBe(2);
    expect(pairOwnTransfers([out, move('i', true, 'Transferência recebida', { date: '2026-10-08' })]).size).toBe(0);
  });
  it('não casa quando o nome é de outra pessoa', () => {
    expect(pairOwnTransfers([move('o', false, 'Pix enviado Sicrano Exemplo'), move('i', true, 'Pix recebido')]).size).toBe(0);
  });
});
