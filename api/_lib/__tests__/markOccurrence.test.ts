import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fakeDb.js';

let tables: Record<string, Row[]>;
vi.mock('../supabaseAdmin.js', () => ({ admin: () => fakeDb(tables) }));
const { markOccurrence } = await import('../finance.js');

const rec = { id: 'r', wallet_id: 'w', description: 'Aluguel', kind: 'expense', amount_cents: 85000, category_id: 'c', account_id: 'cc', day: 5, shared: false };
const bundle = { accounts: [{ id: 'cc', name: 'Conta', kind: 'checking', archived: false }], invoices: [] };
const mark = (cents: number) => markOccurrence(bundle as never, 'w', rec as never, 11, 2026, cents, 'u', 'u', 'app', '2026-12-29');
const bankTx = (o: Row): Row => ({
  id: 'b', wallet_id: 'w', account_id: 'cc', kind: 'expense', amount_cents: 80000, date: '2026-12-06', source: 'import',
  description: 'PIX MERCADO', recurrence_id: null, category_user_at: null, ...o,
});

describe('baixa de fixo em conta ligada ao banco', () => {
  beforeEach(() => {
    tables = { bank_accounts: [{ account_id: 'cc', import_from: '2026-11-01' }], transactions: [bankTx({})], recurrences: [{ ...rec }] };
  });

  it('zero resolve o mês sem se ligar a um lançamento parecido do banco', async () => {
    await mark(0);
    expect(tables.transactions[0].recurrence_id).toBeNull();
    expect(tables.transactions[1]).toMatchObject({ recurrence_id: 'r', occ_month: 12, occ_year: 2026, amount_cents: 0, status: 'cleared' });
  });

  it('com valor, liga ao lançamento do banco em vez de criar outro', async () => {
    await mark(85000);
    expect(tables.transactions).toHaveLength(1);
    expect(tables.transactions[0]).toMatchObject({ recurrence_id: 'r', amount_cents: 80000 });
  });

  it('zerar o que já está ligado não apaga o valor do banco', async () => {
    tables.transactions = [bankTx({ recurrence_id: 'r', occ_month: 12, occ_year: 2026, status: 'cleared' })];
    await expect(mark(0)).rejects.toThrow('Desmarque antes');
    expect(tables.transactions[0].amount_cents).toBe(80000);
  });
});
