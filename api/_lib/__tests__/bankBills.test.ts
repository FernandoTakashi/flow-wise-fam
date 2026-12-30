import { describe, expect, it } from 'vitest';
import { planInvoices, usualGapDays, type InvoiceRowDb } from '../bankBills.js';

const inv = (id: string, m: number, y: number, o: Partial<InvoiceRowDb> = {}): InvoiceRowDb => ({
  id, ref_month: m, ref_year: y, closing_date: '2000-01-01', due_date: '2000-01-01', status: 'open',
  bank_bill_id: null, bank_total_cents: null, bank_paid_cents: null, ...o,
});
const bill = (id: string, closing: string, due: string, total: number, paid: [string, number][] = []) => ({
  id, billClosingDate: `${closing}T00:00:00.000Z`, dueDate: `${due}T00:00:00.000Z`, totalAmount: total,
  payments: paid.map(([d, v]) => ({ paymentDate: d, amount: v })),
});
// fecha no fim do mês e vence dia 6 do seguinte: a fatura que vence em dezembro é a de novembro
const card = { closing_day: 29, due_day: 6 };
const bills = [
  bill('b9', '2026-09-29', '2026-10-06', 500, [['2026-10-01', 500]]),
  bill('b10', '2026-10-30', '2026-11-06', 700, [['2026-10-30', 700]]),
  bill('b11', '2026-11-27', '2026-12-07', 1000, [['2026-12-08', 1000]]),
];
const plan = (o: Partial<Parameters<typeof planInvoices>[0]>) => new Map(planInvoices({
  bills, invoices: [inv('nov', 11, 2026), inv('dez', 12, 2026), inv('jan', 1, 2027)], card, todayISO: '2026-12-29',
  payments: [{ date: '2026-12-08', cents: 100000 }], spentByInvoice: new Map([['dez', 90000], ['jan', 5000]]), ...o,
}).map((p) => [p.id, p]));

describe('faturas do banco', () => {
  it('intervalo entre fechar e vencer é o mais comum, não o esticado pelo fim de semana', () => {
    expect(usualGapDays([{ closing: '2026-11-27', due: '2026-12-07' }, { closing: '2026-10-30', due: '2026-11-06' }, { closing: '2026-09-29', due: '2026-10-06' }])).toBe(7);
  });

  it('fatura publicada usa datas, total e pagamento do banco', () => {
    expect(plan({}).get('nov')).toMatchObject({ closing_date: '2026-11-27', due_date: '2026-12-07', bank_total_cents: 100000, bank_paid_cents: 100000, status: 'paid' });
  });

  it('a que o banco não fechou continua aberta, com fechamento estimado', () => {
    expect(plan({}).get('dez')).toMatchObject({ status: 'open', closing_date: '2026-12-30', due_date: '2027-01-06', bank_paid_cents: 0 });
  });

  it('pagar adiantado não fecha a fatura: fica aberta com o valor abatido', () => {
    const p = plan({ payments: [{ date: '2026-12-08', cents: 100000 }, { date: '2026-12-20', cents: 40000 }] });
    expect(p.get('dez')).toMatchObject({ status: 'open', bank_paid_cents: 40000 });
    expect(p.get('jan')).toMatchObject({ status: 'open', bank_paid_cents: 0 });
  });

  it('fechou e só parte foi paga: não vira paga', () => {
    const o = { todayISO: '2026-12-31', payments: [{ date: '2026-12-08', cents: 100000 }, { date: '2026-12-28', cents: 2290 }] };
    expect(plan(o).get('dez')).toMatchObject({ status: 'closed', bank_paid_cents: 2290 });
  });

  it('fechou e os pagamentos somados cobrem o total: paga', () => {
    const o = { todayISO: '2026-12-31', payments: [{ date: '2026-12-08', cents: 100000 }, { date: '2026-12-26', cents: 60000 }, { date: '2026-12-28', cents: 29999 }] };
    expect(plan(o).get('dez')).toMatchObject({ status: 'paid' });
  });

  it('pagamento que o banco ainda não listou na fatura conta pra ela primeiro', () => {
    const semPagamento = [...bills.slice(0, 2), bill('b11', '2026-11-27', '2026-12-07', 1000)];
    const p = plan({ bills: semPagamento });
    expect(p.get('nov')).toMatchObject({ status: 'paid', bank_paid_cents: 100000 });
    expect(p.get('dez')).toMatchObject({ bank_paid_cents: 0 });
  });

  describe('adiantado listado na fatura anterior (Nubank)', () => {
    const pagas: [string, number][] = [['2026-12-02', 1000], ['2026-12-26', 420.19], ['2026-12-28', 22.9]];
    const recebidos = [{ date: '2026-12-02', cents: 100000 }, { date: '2026-12-26', cents: 42019 }, { date: '2026-12-28', cents: 2290 }];
    const o = { payments: recebidos, spentByInvoice: new Map([['nov', 100000], ['dez', 44310], ['jan', 2140]]) };
    const nov = bill('b11', '2026-11-27', '2026-12-07', 1000, pagas);

    it('fatura publicada zerada volta a mostrar o total das compras, paga', () => {
      const p = plan({ ...o, bills: [...bills.slice(0, 2), nov, bill('b12', '2026-12-29', '2027-01-06', 0)] });
      expect(p.get('nov')).toMatchObject({ status: 'paid', bank_total_cents: 100000, bank_paid_cents: 100000 });
      expect(p.get('dez')).toMatchObject({ status: 'paid', bank_total_cents: 44309, bank_paid_cents: 44309 });
      expect(p.get('jan')).toMatchObject({ status: 'open', bank_paid_cents: 0 });
    });

    it('antes de a seguinte fechar, o adiantado abate a que está aberta', () => {
      expect(plan({ ...o, bills: [...bills.slice(0, 2), nov] }).get('dez')).toMatchObject({ status: 'open', bank_paid_cents: 44309 });
    });

    it('banco que publica o total cheio não soma o adiantado de novo', () => {
      const p = plan({ ...o, bills: [...bills.slice(0, 2), nov, bill('b12', '2026-12-29', '2027-01-06', 443.1)] });
      expect(p.get('dez')).toMatchObject({ status: 'paid', bank_total_cents: 44310, bank_paid_cents: 44309 });
    });
  });

  it('pagamento repetido na lista do banco não vira adiantamento', () => {
    const repetido = [bills[0], bill('b10', '2026-10-30', '2026-11-06', 700, [['2026-11-02', 700], ['2026-11-02', 700]]), bills[2]];
    const p = plan({ bills: repetido, payments: [{ date: '2026-11-02', cents: 70000 }, { date: '2026-12-08', cents: 100000 }] });
    expect(p.get('nov')).toMatchObject({ status: 'paid', bank_total_cents: 100000, bank_paid_cents: 100000 });
    expect(p.get('dez')).toMatchObject({ status: 'open', bank_paid_cents: 0 });
  });

  it('sobra antiga, de antes da importação, não abate a fatura aberta', () => {
    const antiga = [bill('b9', '2026-09-29', '2026-10-06', 500, [['2026-10-01', 500], ['2026-10-20', 21.4]]), ...bills.slice(1)];
    expect(plan({ bills: antiga }).get('dez')).toMatchObject({ bank_paid_cents: 0 });
  });

  it('o que faltou pagar e o banco deu de desconto depois de fechar quita a fatura', () => {
    const only = [bill('b', '2026-11-27', '2026-12-07', 1000, [['2026-12-05', 900]])];
    const o = { bills: only, payments: [{ date: '2026-12-05', cents: 90000 }], spentByInvoice: new Map([['nov', 100000]]) };
    expect(plan(o).get('nov')).toMatchObject({ status: 'closed', bank_paid_cents: 90000 });
    expect(plan({ ...o, credits: [{ date: '2026-12-04', cents: 10000 }] }).get('nov')).toMatchObject({ status: 'paid', bank_total_cents: 100000 });
    expect(plan({ ...o, credits: [{ date: '2026-12-04', cents: 4000 }] }).get('nov')).toMatchObject({ status: 'closed' });
  });

  it('sem mudança não gera atualização', () => {
    const first = plan({});
    const same = [inv('nov', 11, 2026, first.get('nov')), inv('dez', 12, 2026, first.get('dez')), inv('jan', 1, 2027, first.get('jan'))];
    expect(plan({ invoices: same }).size).toBe(0);
  });
});
