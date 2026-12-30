import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fakeDb.js';

let tables: Record<string, Row[]>;
vi.mock('../supabaseAdmin.js', () => ({ admin: () => fakeDb(tables) }));
const { updateEntry } = await import('../finance.js');

const parcel = (no: number, refMonth: number, o: Row = {}): Row => ({
  id: `p${no}`, wallet_id: 'w', account_id: 'k', kind: 'expense', amount_cents: 10000, date: '2026-06-10', source: 'import', description: `SOFA 0${no}/03`,
  recurrence_id: null, occ_month: null, occ_year: null, category_id: 'c', ref_month: refMonth, ref_year: 2026, installment_no: no, installment_of: 3,
  other_person_id: null, other_cents: null, ...o,
});
const of = (id: string) => tables.transactions.find((t) => t.id === id)!;
const save = (id: string, patch: Parameters<typeof updateEntry>[3]) => updateEntry({ accounts: tables.accounts, invoices: [] } as never, 'w', id, patch);

beforeEach(() => {
  tables = {
    accounts: [{ id: 'k', wallet_id: 'w', kind: 'card', name: 'Cartão', closing_day: 3, due_day: 10 }],
    other_people: [{ id: 'bia', wallet_id: 'w', name: 'Bia' }, { id: 'fora', wallet_id: 'x', name: 'Fora' }],
    period_locks: [{ wallet_id: 'w', ref_month: 5, ref_year: 2026 }], bank_accounts: [], recurrences: [],
    transactions: [parcel(1, 5), parcel(2, 6), parcel(3, 7), parcel(9, 8, { id: 'outra', installment_no: 1 }),
      parcel(1, 6, { id: 'dev', kind: 'income', description: 'CANCELAMENTO DE COMPRA - Loja', installment_no: null, installment_of: null })],
  };
});

describe('de quem é o lançamento', () => {
  it('marca as outras parcelas da compra, menos as de mês fechado', async () => {
    await save('p2', { otherPersonId: 'bia', otherCents: null });
    expect(['p1', 'p2', 'p3', 'outra', 'dev'].map((id) => of(id).other_person_id)).toEqual([null, 'bia', 'bia', null, null]);
  });
  it('recusa pessoa de outra carteira e parte maior que o valor', async () => {
    await expect(save('p2', { otherPersonId: 'fora' })).rejects.toThrow('Pessoa não encontrada');
    await expect(save('p2', { otherPersonId: 'bia', otherCents: 10001 })).rejects.toThrow('caber no valor');
    await expect(save('p2', { otherPersonId: 'bia', otherCents: -1 })).rejects.toThrow('caber no valor');
    expect(of('p2').other_person_id).toBeNull();
  });
  it('zero diz que é nosso no cartão de outra pessoa', async () => {
    await save('p2', { otherPersonId: null, otherCents: 0 });
    expect(of('p3')).toMatchObject({ other_person_id: null, other_cents: 0 });
  });
  it('outra mudança não mexe na marca', async () => {
    of('p2').other_person_id = 'bia';
    await save('p2', { categoryId: 'c2' });
    expect(of('p2')).toMatchObject({ other_person_id: 'bia', category_id: 'c2' });
  });
});

it('mudar a categoria de uma parcela adiantada não a tira do mês em que o dinheiro saiu', async () => {
  tables.accounts.push({ id: 'cc', wallet_id: 'w', kind: 'checking', name: 'Conta', closing_day: null, due_day: null });
  tables.transactions.push(parcel(1, 12, { id: 'emp', account_id: 'cc', installment_no: null, installment_of: null, recurrence_id: 'r', occ_month: 2, occ_year: 2027 }));
  await save('emp', { categoryId: 'c2' });
  expect(of('emp')).toMatchObject({ ref_month: 12, ref_year: 2026, category_id: 'c2' });
});

it('a devolução que veio do banco no cartão aceita categoria', async () => {
  await save('dev', { categoryId: 'c2' });
  expect(of('dev').category_id).toBe('c2');
});
