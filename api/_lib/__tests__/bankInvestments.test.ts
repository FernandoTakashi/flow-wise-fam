import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PluggyInvestment } from '../pluggy.js';

let remote: PluggyInvestment[] | Error = [];
vi.mock('../pluggy.js', async (orig) => ({
  ...(await orig<typeof import('../pluggy.js')>()),
  listInvestments: async () => { if (remote instanceof Error) throw remote; return remote; },
}));
const { mapPluggyInvestment, syncInvestments } = await import('../bankInvestments.js');
const { isInvestMove } = await import('../bankCategories.js');

const cdb = (o: Partial<PluggyInvestment>): PluggyInvestment => ({
  id: 'x', name: 'CDB - BANCO EXEMPLO', type: 'FIXED_INCOME', subtype: 'CDB', balance: 105.5, amountOriginal: 100,
  rate: 100, rateType: 'CDI', purchaseDate: '2026-12-05T03:00:00.000Z', dueDate: '2028-12-04T03:00:00.000Z', ...o,
});

describe('mapPluggyInvestment', () => {
  it('guarda saldo, aplicado e datas de São Paulo', () => {
    expect(mapPluggyInvestment(cdb({}))).toMatchObject({
      external_id: 'x', balance_cents: 10550, applied_cents: 10000, purchase_date: '2026-12-05', due_date: '2028-12-04',
    });
  });
  it('resgatada por inteiro não aparece; sem valor aplicado fica em branco', () => {
    expect(mapPluggyInvestment(cdb({ balance: 0, amountOriginal: 0 }))).toBeNull();
    expect(mapPluggyInvestment(cdb({ amountOriginal: 0 }))?.applied_cents).toBeNull();
  });
});

describe('syncInvestments', () => {
  const conn = { id: 'c', wallet_id: 'w', external_item_id: 'item' };
  const creds = { clientId: '', clientSecret: '' };
  /** Só o upsert e o delete que a função usa. */
  const fake = (rows: Record<string, unknown>[]) => ({
    from: () => ({
      upsert: async (list: Record<string, unknown>[]) => {
        for (const r of list) {
          const cur = rows.find((x) => x.external_id === r.external_id);
          if (cur) Object.assign(cur, r); else rows.push(r);
        }
        return { error: null };
      },
      delete: () => ({ eq: (_k: string, id: unknown) => ({ lt: async (_c: string, at: string) => {
        for (const r of [...rows]) if (r.connection_id === id && String(r.refreshed_at) < at) rows.splice(rows.indexOf(r), 1);
        return { error: null };
      } }) }),
    }),
  }) as unknown as SupabaseClient;
  const old = (o: Record<string, unknown>): Record<string, unknown> => ({ connection_id: 'c', refreshed_at: '2026-01-01T00:00:00.000Z', ...o });

  it('atualiza o que segue ativo e tira o que foi resgatado, sem mexer em outra conexão', async () => {
    const rows = [old({ external_id: 'x', balance_cents: 1 }), old({ external_id: 'gone' }), old({ external_id: 'other', connection_id: 'c2' })];
    remote = [cdb({}), cdb({ id: 'gone', balance: 0 })];
    await syncInvestments(fake(rows), conn, creds);
    expect(rows.map((r) => r.external_id)).toEqual(['x', 'other']);
    expect(rows[0]).toMatchObject({ balance_cents: 10550 });
  });

  it('banco sem resposta não apaga o que já estava', async () => {
    const rows = [old({ external_id: 'x' })];
    remote = new Error('fora do ar');
    await expect(syncInvestments(fake(rows), conn, creds)).rejects.toThrow();
    expect(rows).toHaveLength(1);
  });
});

describe('isInvestMove', () => {
  it('só aplicação e resgate de verdade', () => {
    expect(isInvestMove('03020000', 'Resgate CDB DI')).toBe(true);
    expect(isInvestMove('03000000', 'Aplicação RDB')).toBe(true);
    expect(isInvestMove('03010000', 'APLIC AUTOMATICA')).toBe(false);
    expect(isInvestMove('03000000', 'RENTAB.INVEST FACIL')).toBe(false);
    expect(isInvestMove('04000000', 'Transferência mesma titularidade')).toBe(false);
  });
});
