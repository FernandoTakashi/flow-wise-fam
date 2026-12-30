import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fakeDb.js';

const remote: { list: { id: string; categoryId: string }[] | Error } = { list: [] };
vi.mock('../pluggy.js', async (orig) => ({
  ...(await orig<typeof import('../pluggy.js')>()),
  listTransactions: async () => { if (remote.list instanceof Error) throw remote.list; return remote.list; },
}));
vi.mock('../pluggyCreds.js', () => ({ credsForConnection: async () => ({ clientId: '', clientSecret: '' }) }));
const { separateOlder } = await import('../recategorize.js');

describe('meses antigos do carro', () => {
  let tables: Record<string, Row[]>;
  const tx = (id: string, description: string, x: Row = {}): Row => ({
    id, external_id: `e-${id}`, wallet_id: 'w', account_id: 'c', source: 'import', kind: 'expense', description, date: '2026-02-10',
    category_id: 'geral', category_user_at: null, recurrence_id: null, ref_month: 2, ref_year: 2026, ...x,
  });
  const cat = (id: string, name: string) => ({ id, name, kind: 'expense', wallet_id: 'w', archived: false });
  const where = () => Object.fromEntries(tables.transactions.map((t) => [t.id, t.category_id]));
  beforeEach(() => {
    remote.list = [
      { id: 'e-corrida', categoryId: '19010000' }, { id: 'e-vaga', categoryId: '19050002' }, { id: 'e-onibus', categoryId: '19020000' },
      { id: 'e-escolhido', categoryId: '19010000' }, { id: 'e-fixo', categoryId: '19050002' }, { id: 'e-fechado', categoryId: '19010000' },
    ];
    tables = {
      categories: [cat('geral', 'Transporte'), cat('uber', 'Uber'), cat('vaga', 'Estacionamento'), cat('outra', 'Lazer')],
      period_locks: [{ wallet_id: 'w', ref_month: 1, ref_year: 2026 }],
      bank_accounts: [{ wallet_id: 'w', account_id: 'c', external_account_id: 'x', bank_connections: { credential_id: null } }],
      transactions: [
        tx('corrida', 'APP CORRIDA'), tx('vaga', 'PARK SUL'), tx('onibus', 'VIACAO AZUL'),
        tx('escolhido', 'CARONA NORTE', { category_user_at: '2026-03-01' }), tx('fixo', 'GARAGEM', { recurrence_id: 'r' }),
        tx('fechado', 'APP CORRIDA', { ref_month: 1 }), tx('sumiu', 'UBER *TRIP'), tx('recente', 'UBER *TRIP', { category_id: 'uber', date: '2026-12-01', ref_month: 12 }),
      ],
    };
  });

  it('o código do banco decide; escolha da pessoa, conta fixa e mês fechado ficam', async () => {
    expect(await separateOlder(fakeDb(tables), 'w')).toEqual({ moved: 3 });
    expect(where()).toEqual({
      corrida: 'uber', vaga: 'vaga', onibus: 'geral', escolhido: 'geral', fixo: 'geral', fechado: 'geral', sumiu: 'uber', recente: 'uber',
    });
    expect(await separateOlder(fakeDb(tables), 'w')).toEqual({ moved: 0 });
  });

  it('banco fora do ar: vale o que o mesmo lugar já recebeu', async () => {
    remote.list = new Error('fora do ar');
    expect(await separateOlder(fakeDb(tables), 'w')).toEqual({ moved: 1 });
    expect(where()).toMatchObject({ sumiu: 'uber', corrida: 'geral' });
  });

  it('sem categoria específica não há o que separar', async () => {
    tables.categories = [cat('geral', 'Transporte')];
    expect(await separateOlder(fakeDb(tables), 'w')).toEqual({ moved: 0 });
  });
});
