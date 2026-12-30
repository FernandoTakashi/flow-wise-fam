import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluggyLoan } from '../pluggy.js';
import { fakeDb, type Row } from './fakeDb.js';

const { listLoans } = vi.hoisted(() => ({ listLoans: vi.fn() }));
vi.mock('../pluggy.js', async (original) => ({ ...(await original<object>()), listLoans }));
const { loanDeposits, planLoan, syncLoans } = await import('../bankLoans.js');

const loan = (o: Partial<PluggyLoan> = {}): PluggyLoan => ({
  id: 'l1', contractAmount: 2000, contractDate: '2026-06-10T00:00:00.000Z', firstInstallmentDueDate: '2026-08-05T00:00:00.000Z',
  installmentPeriodicity: 'MONTHLY', nextInstallmentAmount: 710.3456, installments: { totalNumberOfInstallments: 3, paidInstallments: 0 }, ...o,
});

describe('planLoan', () => {
  it('usa o dia escrito no contrato e arredonda a parcela', () => {
    expect(planLoan(loan())).toEqual({ description: 'Empréstimo de R$ 2.000', amount_cents: 71035, day: 5, start_date: '2026-08-01', installments_total: 3, installments_done: 0 });
  });
  it('já com parcelas pagas, começa na próxima', () => {
    expect(planLoan(loan({ firstInstallmentDueDate: '2026-12-05T00:00:00.000Z', installments: { totalNumberOfInstallments: 6, paidInstallments: 2 } })))
      .toMatchObject({ start_date: '2027-02-01', installments_done: 2 });
  });
  it('quitado e cheque especial não viram conta fixa', () => {
    expect(planLoan(loan({ nextInstallmentAmount: 0, installments: { totalNumberOfInstallments: 3, paidInstallments: 3 } }))).toBeNull();
    expect(planLoan(loan({ firstInstallmentDueDate: null, installmentPeriodicity: 'WITHOUT_REGULAR_PERIODICITY' }))).toBeNull();
  });
});

describe('syncLoans', () => {
  const conn = { id: 'c', wallet_id: 'w', external_item_id: 'i' };
  const creds = { clientId: 'x', clientSecret: 'y' };
  let t: Record<string, Row[]>;
  beforeEach(() => {
    listLoans.mockResolvedValue([loan()]);
    t = { bank_accounts: [{ connection_id: 'c', type: 'BANK', account_id: 'conta' }], bank_loans: [], recurrences: [] };
  });
  const sync = () => syncLoans(fakeDb(t), conn, creds);

  it('cria a conta fixa uma vez, e não recria a que a pessoa apagou', async () => {
    await sync(); await sync();
    expect(t.recurrences).toHaveLength(1);
    expect(t.recurrences[0]).toMatchObject({ wallet_id: 'w', kind: 'expense', account_id: 'conta', amount_cents: 71035 });
    t.recurrences.length = 0;
    await sync();
    expect(t.recurrences).toHaveLength(0);
  });
  it('não duplica o que já estava cadastrado', async () => {
    t.recurrences.push({ wallet_id: 'w', description: 'Empréstimo do banco', kind: 'expense', active: true, amount_cents: 71000, installments_total: null });
    await sync();
    expect(t.recurrences).toHaveLength(1);
  });
  it('sem conta ligada espera, e cria quando ligar', async () => {
    t.bank_accounts[0].account_id = null;
    await sync();
    expect(t.recurrences).toHaveLength(0);
    t.bank_accounts[0].account_id = 'conta';
    await sync();
    expect(t.recurrences).toHaveLength(1);
  });
});

it('o dinheiro emprestado é a entrada do mesmo valor, no mesmo banco, logo depois do contrato', () => {
  const move = (id: string, o: object = {}) => ({ id, incoming: true, accountId: 'a', date: '2026-06-11', amountCents: 200000, description: 'Crédito em conta', ownerName: null, ...o });
  const moves = [move('fora', { accountId: 'b' }), move('antes', { date: '2026-06-09' }), move('sai', { incoming: false }), move('certo'), move('depois', { date: '2026-06-13' })];
  const refs = [{ contractCents: 200000, contractDate: '2026-06-10', connectionId: 'c' }];
  expect([...loanDeposits(moves, refs, new Map([['a', 'c'], ['b', 'd']]))]).toEqual(['certo']);
});
