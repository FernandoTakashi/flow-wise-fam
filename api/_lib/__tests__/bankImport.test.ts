import { describe, expect, it } from 'vitest';
import { mapPluggyTx } from '../bankImport.js';
import type { PluggyTransaction } from '../pluggy.js';

const checking = { kind: 'checking', closing_day: null, due_day: null };
const card = { kind: 'card', closing_day: 29, due_day: 6 };
const visa = { kind: 'card', closing_day: 3, due_day: 10 };

const tx = (p: Partial<PluggyTransaction>): PluggyTransaction => ({
  id: 'x', accountId: 'a', date: '2026-11-10T19:20:15.083Z', description: '', amount: 0,
  type: 'DEBIT', status: 'POSTED', ...p,
});

describe('mapPluggyTx', () => {
  it('conta: saída negativa vira despesa em centavos, data em São Paulo', () => {
    // 02:59:59Z = 23:59 do dia anterior em SP
    const m = mapPluggyTx(tx({ amount: -80.50, date: '2026-11-11T02:59:59.999Z', description: 'Débito automático DA OPERADORA' }), checking);
    expect(m).toMatchObject({ kind: 'expense', amount_cents: 8050, date: '2026-11-10', status: 'cleared', ref_month: 11, ref_year: 2026 });
    expect(m.invoiceRef).toBeNull();
  });

  it('conta: entrada positiva vira receita', () => {
    expect(mapPluggyTx(tx({ amount: 1500, type: 'CREDIT' }), checking).kind).toBe('income');
  });

  it('conta: pagamento de fatura é transferência de saída, não despesa', () => {
    const m = mapPluggyTx(tx({ amount: -300.25, description: 'Pagamento de fatura Fatura Pag' }), checking);
    expect(m).toMatchObject({ kind: 'transfer', transfer_credit: false, amount_cents: 30025 });
  });

  it('conta: PIX entre contas próprias e aplicação/resgate são transferência', () => {
    expect(mapPluggyTx(tx({ amount: -100, categoryId: '04000000', description: 'Pix' }), checking))
      .toMatchObject({ kind: 'transfer', transfer_credit: false });
    expect(mapPluggyTx(tx({ amount: 200, categoryId: '03020000', description: 'Resgate CDB DI' }), checking))
      .toMatchObject({ kind: 'transfer', transfer_credit: true });
    // PIX de/para outra pessoa continua gasto/receita
    expect(mapPluggyTx(tx({ amount: -50, categoryId: '05070000', description: 'Pix enviado Fulana' }), checking).kind).toBe('expense');
  });

  it('cartão: compra parcelada usa a fatura que o banco informa (vencimento → fechamento)', () => {
    const m = mapPluggyTx(tx({
      amount: 40.5, status: 'PENDING', date: '2027-06-26T03:00:00.000Z', description: 'LOJA EXEMPLO10/10',
      creditCardMetadata: { installmentNumber: 10, totalInstallments: 10, billForecastDate: '2027-07' },
    }), card);
    expect(m).toMatchObject({
      kind: 'expense', status: 'pending', date: '2027-06-26', installment_no: 10, installment_of: 10,
      ref_month: 6, ref_year: 2027, invoiceRef: { refMonth: 6, refYear: 2027 },
    });
  });

  it('cartão: fatura que vence no começo do mês pertence ao mês anterior', () => {
    const ref = (billForecastDate: string, acc: typeof card) =>
      mapPluggyTx(tx({ amount: 10, creditCardMetadata: { billForecastDate } }), acc).invoiceRef;
    expect(ref('2026-12', card)).toEqual({ refMonth: 11, refYear: 2026 });
    expect(ref('2027-01', card)).toEqual({ refMonth: 12, refYear: 2026 });
    // fecha dia 3 e vence dia 10: mesma regra
    expect(ref('2027-01', visa)).toEqual({ refMonth: 12, refYear: 2026 });
    // vence depois do dia 14: é do próprio mês
    expect(ref('2026-12', { ...visa, closing_day: 13, due_day: 20 })).toEqual({ refMonth: 12, refYear: 2026 });
  });

  it('cartão: sem previsão, vale a fatura publicada em que a parcela entrou', () => {
    const p = tx({ amount: 100, date: '2026-09-29T15:00:00.000Z', creditCardMetadata: { installmentNumber: 13, totalInstallments: 21, billId: 'b1' } });
    expect(mapPluggyTx(p, card, '2026-12-29', new Map([['b1', '2026-11-06']])).invoiceRef).toEqual({ refMonth: 10, refYear: 2026 });
    expect(mapPluggyTx(p, card, '2026-12-29').invoiceRef).toEqual({ refMonth: 9, refYear: 2026 });
  });

  it('cartão: sem previsão de fatura, cai pela data de fechamento', () => {
    const m = mapPluggyTx(tx({ amount: 50, date: '2026-11-30T15:00:00.000Z' }), card);
    expect(m.invoiceRef).toEqual({ refMonth: 12, refYear: 2026 });
  });

  it('cartão: pagamento recebido é transferência de entrada; estorno vira receita', () => {
    expect(mapPluggyTx(tx({ amount: -500, type: 'CREDIT', description: 'PAGAMENTO EFETUADO' }), card))
      .toMatchObject({ kind: 'transfer', transfer_credit: true, invoiceRef: null });
    expect(mapPluggyTx(tx({ amount: -30, type: 'CREDIT', description: 'ESTORNO LOJA X' }), card).kind).toBe('income');
  });
});

describe('mapPluggyTx — situação no cartão', () => {
  it('compra já feita em fatura aberta (PENDING na Pluggy) conta como lançamento', () => {
    const m = mapPluggyTx(tx({ amount: 87.5, status: 'PENDING', date: '2026-11-10T15:00:00.000Z' }), card, '2026-11-18');
    expect(m.status).toBe('cleared');
  });
  it('parcela com data futura fica prevista', () => {
    const m = mapPluggyTx(tx({ amount: 40.5, status: 'PENDING', date: '2026-12-26T03:00:00.000Z' }), card, '2026-11-18');
    expect(m.status).toBe('pending');
  });
});
