import { describe, expect, it } from 'vitest';
import { matchRecurrences, type FreeTx, type OpenOccurrence } from '../recurrenceMatch.js';

const occ = (recurrenceId: string, amount: number, p: Partial<OpenOccurrence> = {}): OpenOccurrence => ({
  recurrenceId, description: recurrenceId, amountCents: Math.round(amount * 100), kind: 'expense', accountId: 'a',
  matchText: null, installments: false, dueISO: '2026-11-10', month: 11, year: 2026, ...p,
});
const tx = (id: string, amount: number, description: string, p: Partial<FreeTx> = {}): FreeTx => ({
  id, description, amountCents: Math.round(amount * 100), kind: 'expense', accountId: 'a', date: '2026-11-10', installmentOf: null, ...p,
});
const pairs = (o: OpenOccurrence[], t: FreeTx[]) =>
  Object.fromEntries(matchRecurrences(o, t).map((p) => [p.occurrence.recurrenceId, p.tx.id]));

describe('matchRecurrences', () => {
  it('valor quebrado idêntico liga, mesmo em outra conta', () => {
    expect(pairs([occ('Salário', 1234.56, { kind: 'income' })],
      [tx('1', 1234.56, 'Transferência recebida|EMPRESA', { kind: 'income', accountId: 'b' })])).toEqual({ Salário: '1' });
  });
  it('valor redondo sem o nome não liga; com o nome, liga', () => {
    expect(pairs([occ('Garagem', 100)], [tx('1', 100, 'Pix enviado Fulano')])).toEqual({});
    expect(pairs([occ('Garagem', 100)], [tx('1', 100, 'Boleto GARAGENS X'), tx('2', 100, 'Boleto GARAGEMS LTDA')])).toEqual({ Garagem: '2' });
  });
  it('nome com valor parecido liga; o IOF da assinatura, não', () => {
    expect(pairs([occ('Claude', 110)], [tx('iof', 3.90, 'IOF CLAUDE'), tx('1', 112.40, 'CLAUDE SUBSCRIPTION')])).toEqual({ Claude: '1' });
  });
  it('mesma palavra em dois fixos: o de valor idêntico leva, o outro fica em aberto', () => {
    expect(pairs([occ('Garagem Prédio', 130), occ('Garagem Curso', 100)], [tx('1', 100, 'Boleto GARAGEM CENTRAL')]))
      .toEqual({ 'Garagem Curso': '1' });
  });
  it('dois fixos de valor igual ficam cada um com o mais perto do vencimento', () => {
    expect(pairs([occ('Academia A', 99.9), occ('Academia B', 99.9, { dueISO: '2026-11-28' })],
      [tx('fim', 99.9, 'GYM', { date: '2026-11-30' }), tx('ini', 99.9, 'GYM')])).toEqual({ 'Academia A': 'ini', 'Academia B': 'fim' });
  });
  it('palavra comum não conta como nome; conta de luz reconhece a distribuidora', () => {
    expect(pairs([occ('Conta Luz', 240)], [tx('cel', 245.10, 'CONTA CELULAR')])).toEqual({});
    expect(pairs([occ('Conta Luz', 240)], [tx('luz', 330.20, 'Pagamento|ELETROPAULO')])).toEqual({ 'Conta Luz': 'luz' });
  });
  it('fora da janela, tipo diferente ou compra parcelada não ligam', () => {
    expect(pairs([occ('X', 61.37)], [
      tx('1', 61.37, 'X', { date: '2026-11-25' }), tx('2', 61.37, 'X', { kind: 'income' }), tx('3', 61.37, 'X', { installmentOf: 10 }),
    ])).toEqual({});
  });
  it('regra aprendida vale mesmo com reajuste', () => {
    expect(pairs([occ('Curso', 1000, { matchText: 'FACUL EXEMPLO' })], [tx('1', 1090, 'FACUL EXEMPLO MENSALIDADE')])).toEqual({ Curso: '1' });
  });
});

describe('gasto lançado antes do banco', () => {
  const o = (amount: number, p: Partial<OpenOccurrence> = {}) => occ('Presente', amount, { once: true, ...p });
  it('valor redondo na mesma conta e perto do dia basta, sem o nome', () => {
    expect(pairs([o(200)], [tx('1', 200, 'PIX ENVIADO FULANO', { date: '2026-11-12' })])).toEqual({ Presente: '1' });
    expect(pairs([o(200)], [tx('1', 200, 'X', { date: '2026-11-19' })])).toEqual({});
    expect(pairs([o(200)], [tx('1', 200, 'X', { date: '2026-11-06' })])).toEqual({});
    expect(pairs([o(200)], [tx('1', 200, 'X', { accountId: 'b' })])).toEqual({});
    expect(pairs([o(200)], [tx('1', 210, 'X')])).toEqual({});
  });
  it('compra parcelada: a primeira parcela resolve pelo total, com centavos de sobra', () => {
    const p = (id: string, no: number) => tx(id, 33.33, 'LOJA', { installmentOf: 3, installmentNo: no });
    expect(pairs([o(100)], [p('1', 1)])).toEqual({ Presente: '1' });
    expect(pairs([o(100)], [p('2', 2)])).toEqual({});
  });
});
