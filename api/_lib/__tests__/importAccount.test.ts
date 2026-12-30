import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluggyTransaction } from '../pluggy.js';
import { fakeDb, type Row } from './fakeDb.js';

const remote: { list: PluggyTransaction[]; byAccount: Record<string, PluggyTransaction[] | Error> } = { list: [], byAccount: {} };
vi.mock('../pluggy.js', async (orig) => ({
  ...(await orig<typeof import('../pluggy.js')>()),
  listTransactions: async (_c: unknown, id: string) => {
    const r = remote.byAccount[id] ?? remote.list;
    if (r instanceof Error) throw r;
    return r;
  },
}));
vi.mock('../pluggyCreds.js', () => ({ credsForConnection: async () => ({ clientId: '', clientSecret: '' }) }));
const { importAccount, importWallet } = await import('../bankImport.js');
const { learnCategories } = await import('../bankCategories.js');

const categories = ['Alimentação', 'Transporte', 'Lazer', 'Outros'].map((name) => ({ id: name, name, kind: 'expense' }))
  .concat([{ id: 'Outras receitas', name: 'Outras receitas', kind: 'income' }]);
const p = (id: string, x: Partial<PluggyTransaction>): PluggyTransaction => ({
  id, accountId: 'e', date: '2026-11-10T15:00:00Z', description: 'PADARIA', amount: 10, type: 'DEBIT', status: 'POSTED',
  categoryId: '10000000', ...x,
});
const master = { id: 'mc', kind: 'card', closing_day: 29, due_day: 6 };
const conta = { id: 'cc', kind: 'checking', closing_day: null, due_day: null };

describe('importAccount', () => {
  let tables: Record<string, Row[]>;
  const txs = () => tables.transactions;
  const run = (account: typeof master | typeof conta, syncFrom = '2026-11-01') => importAccount(fakeDb(tables), {
    walletId: 'w', account, externalAccountId: 'e', importFrom: '2026-11-01', syncFrom, ownerId: 'u',
    creds: { clientId: '', clientSecret: '' }, categories,
    learned: learnCategories(txs().filter((r) => r.category_user_at && r.category_id) as never),
  });
  beforeEach(() => { tables = { transactions: [], card_invoices: [] }; });

  it('importa com categoria e fatura certas, e repetir não muda nada', async () => {
    remote.list = [p('1', { creditCardMetadata: { billForecastDate: '2026-12' } })];
    expect(await run(master)).toMatchObject({ created: 1, errors: [] });
    expect(txs()[0]).toMatchObject({ category_id: 'Alimentação', ref_month: 11, ref_year: 2026 });
    expect(tables.card_invoices[0]).toMatchObject({ ref_month: 11, due_date: '2026-12-06' });
    expect(await run(master)).toMatchObject({ created: 0, updated: 0, deleted: 0, errors: [] });
  });

  it('o que já estava importado sem categoria e na fatura errada é corrigido sem duplicar', async () => {
    remote.list = [p('1', { creditCardMetadata: { billForecastDate: '2026-12' } })];
    await run(master);
    Object.assign(txs()[0], { category_id: null, ref_month: 12 });
    expect(await run(master)).toMatchObject({ created: 0, updated: 1, errors: [] });
    expect(txs()).toHaveLength(1);
    expect(txs()[0]).toMatchObject({ category_id: 'Alimentação', ref_month: 11 });
  });

  it('conta com mais de 1.000 lançamentos não duplica nem apaga', async () => {
    remote.list = Array.from({ length: 1500 }, (_, i) => p(`t${i}`, { amount: i + 1 }));
    expect(await run(conta)).toMatchObject({ created: 1500, errors: [] });
    expect(await run(conta)).toMatchObject({ created: 0, updated: 0, deleted: 0, errors: [] });
  });

  it('o que é mais velho do que a Pluggy ainda guarda fica; o que sumiu no meio sai', async () => {
    remote.list = [p('velho', { date: '2026-11-02T15:00:00Z' }), p('meio', { amount: 20 }), p('novo', { amount: 30, date: '2026-12-10T15:00:00Z' })];
    await run(conta);
    remote.list = [p('b', { amount: 5, date: '2026-11-08T15:00:00Z' }), p('novo', { amount: 30, date: '2026-12-10T15:00:00Z' })];
    expect(await run(conta)).toMatchObject({ created: 1, deleted: 1 });
    expect(txs().map((r) => r.external_id).sort()).toEqual(['b', 'novo', 'velho']);
    remote.list = [];
    expect(await run(conta)).toMatchObject({ deleted: 0 });
  });

  it('relendo só o período recente, o resto não é tocado', async () => {
    remote.list = [p('velho', { date: '2026-11-02T15:00:00Z' }), p('novo', { date: '2026-12-10T15:00:00Z' })];
    await run(conta);
    remote.list = [p('velho', { date: '2026-11-02T15:00:00Z', amount: 99 }), p('novo', { date: '2026-12-10T15:00:00Z', amount: 12 })];
    expect(await run(conta, '2026-12-01')).toMatchObject({ created: 0, updated: 1, deleted: 0 });
    expect(txs().find((r) => r.external_id === 'velho')!.amount_cents).toBe(1000);
  });

  it('estorno no cartão recebe categoria de despesa', async () => {
    remote.list = [p('e', { amount: -10, description: 'CANCELAMENTO DE COMPRA' })];
    await run(master);
    expect(txs()[0]).toMatchObject({ kind: 'income', category_id: 'Alimentação' });
  });

  it('mantém a escolha do usuário e a usa nos próximos do mesmo lugar', async () => {
    remote.list = [p('1', {}), p('0', { date: '2026-11-05T15:00:00Z' })];
    await run(master);
    Object.assign(txs().find((r) => r.external_id === '1')!, { category_id: 'Lazer', category_user_at: '2026-11-11T00:00:00Z' });
    remote.list.push(p('2', { date: '2026-12-10T15:00:00Z' }));
    await run(master);
    const cat = (id: string) => txs().find((r) => r.external_id === id)!.category_id;
    expect([cat('0'), cat('1'), cat('2')]).toEqual(['Alimentação', 'Lazer', 'Lazer']);
  });

  it('o nome dado pela pessoa sobrevive à releitura, até quando o banco muda o texto', async () => {
    remote.list = [p('1', {})];
    await run(conta);
    txs()[0].note = 'Café da reunião';
    remote.list = [p('1', { description: 'PADARIA DO CENTRO' })];
    await run(conta);
    expect(txs()[0]).toMatchObject({ note: 'Café da reunião', description: 'PADARIA DO CENTRO' });
  });
  it('quem gastou nasce em aberto, e a escolha do usuário sobrevive à próxima importação', async () => {
    remote.list = [p('1', {})];
    await run(master);
    expect(txs()[0]).toMatchObject({ member_id: null, created_by: 'u' });
    Object.assign(txs()[0], { member_id: 'outra-pessoa' });
    remote.list = [p('1', { amount: 12 })];
    expect(await run(master)).toMatchObject({ updated: 1 });
    expect(txs()[0]).toMatchObject({ member_id: 'outra-pessoa', amount_cents: 1200 });
  });

  it('PIX próprio importado como gasto vira transferência; ligado a fixo fica como está', async () => {
    const pix = { categoryId: '04000000', description: 'Pix enviado Eu' };
    remote.list = [p('1', { amount: -100, ...pix }), p('2', { amount: -50, ...pix })];
    await run(conta);
    Object.assign(txs()[0], { kind: 'expense' });
    Object.assign(txs()[1], { kind: 'expense', recurrence_id: 'fixo', category_id: 'Outros' });
    await run(conta);
    expect(txs().map((r) => r.kind)).toEqual(['transfer', 'expense']);
  });
});

describe('importWallet — dinheiro entre contas da mesma carteira', () => {
  let tables: Record<string, Row[]>;
  const link = (id: string, owner: string) => ({
    id: `ba-${id}`, wallet_id: 'w', external_account_id: id, import_from: '2026-11-01', account_id: id, type: 'BANK',
    bank_connections: { created_by: owner, credential_id: null }, accounts: { id, kind: 'checking', closing_day: null, due_day: null },
  });
  const run = () => importWallet(fakeDb(tables), 'w');
  const tx = (id: string) => tables.transactions.find((r) => r.external_id === id)!;
  beforeEach(() => {
    tables = {
      transactions: [], card_invoices: [], recurrences: [],
      categories: categories.map((c) => ({ ...c, wallet_id: 'w', archived: false })),
      profiles: [{ id: 'ana', name: 'Ana Souza' }, { id: 'beto', name: 'Beto Lima' }],
      bank_accounts: [link('salario', 'ana'), link('dia', 'ana'), link('beto', 'beto')],
    };
    remote.byAccount = {
      // a transferência dela pra ela mesma vem como gasto comum no banco de origem
      salario: [p('s1', { amount: -5000, description: 'PIX ENVIADO - DES Ana Maria 10/11 - DOCTO: 1', categoryId: '05000000' })],
      dia: [
        p('d1', { amount: 5000, description: 'Transferência Recebida|ANA MARIA SOUZA', categoryId: '04000000' }),
        p('d2', { amount: -3000, description: 'Transferência enviada pelo Pix|BETO CARLOS LIMA', categoryId: '05000000' }),
        p('d3', { amount: -80, description: 'Transferência enviada pelo Pix|CARLA DIAS', categoryId: '05000000' }),
      ],
      beto: [
        p('b1', { amount: 3000, description: 'Pix recebido Ana Maria Souza', categoryId: '05000000' }),
        p('b2', { amount: 80, description: 'Pix recebido Davi Reis', categoryId: '05000000' }),
      ],
    };
  });

  it('os dois lados viram transferência; valor igual com outra pessoa continua gasto e receita', async () => {
    expect(await run()).toMatchObject({ created: 6, errors: [] });
    expect(['s1', 'd1', 'd2', 'b1'].map((id) => [tx(id).kind, tx(id).transfer_credit]))
      .toEqual([['transfer', false], ['transfer', true], ['transfer', false], ['transfer', true]]);
    expect([tx('d3').kind, tx('b2').kind]).toEqual(['expense', 'income']);
    expect(await run()).toMatchObject({ created: 0, updated: 0, deleted: 0, errors: [] });
  });

  it('PIX de sábado que o outro banco só lança na segunda é transferência; entrada antes da saída, não', async () => {
    remote.byAccount = {
      salario: [],
      dia: [
        p('sab', { amount: -600, date: '2026-11-14T15:00:00Z', description: 'Transferência enviada pelo Pix|BETO CARLOS LIMA', categoryId: '05000000' }),
        p('dep', { amount: -70, date: '2026-11-20T15:00:00Z', description: 'Transferência enviada pelo Pix|BETO CARLOS LIMA', categoryId: '05000000' }),
      ],
      beto: [
        p('seg', { amount: 600, date: '2026-11-16T15:00:00Z', description: 'Pix recebido', categoryId: '05000000' }),
        p('antes', { amount: 70, date: '2026-11-17T15:00:00Z', description: 'Pix recebido', categoryId: '05000000' }),
      ],
    };
    await run();
    expect(['sab', 'seg', 'dep', 'antes'].map((id) => tx(id).kind)).toEqual(['transfer', 'transfer', 'expense', 'income']);
  });

  it('PIX no crédito e PIX devolvido só passam pela conta', async () => {
    remote.byAccount.dia = [
      p('entra', { amount: 20, description: 'Valor adicionado na conta por cartão de crédito|PIX no Crédito', categoryId: '05000000' }),
      p('sai', { amount: -20, description: 'Transferência enviada|DAVI REIS', categoryId: '05000000' }),
      p('outro', { amount: -20, description: 'Transferência enviada|CARLA DIAS', categoryId: '05000000' }),
      p('foi', { amount: -90, description: 'Transferência enviada|POUSADA', categoryId: '05000000' }),
      p('voltou', { amount: 90, date: '2026-11-12T15:00:00Z', description: 'Estorno - Transferência enviada|POUSADA', categoryId: '05000000' }),
    ];
    await run();
    expect([tx('foi').kind, tx('voltou').kind]).toEqual(['transfer', 'transfer']);
    expect([tx('entra').kind, tx('sai').kind, tx('outro').kind]).toEqual(['transfer', 'transfer', 'expense']);
  });

  it('corrige o que já tinha entrado como gasto/receita e solta o fixo que estava ligado', async () => {
    const all = remote.byAccount;
    remote.byAccount = { ...all, salario: [], dia: [] };
    await run();
    expect(tx('b1').kind).toBe('income');
    Object.assign(tx('b1'), { recurrence_id: 'salario-ana', occ_month: 11, occ_year: 2026 });
    remote.byAccount = all;
    await run();
    expect(tx('b1')).toMatchObject({ kind: 'transfer', transfer_credit: true, recurrence_id: null, occ_month: null, category_id: null });
  });

  it('se um banco falha na hora, a transferência já reconhecida não volta a ser gasto', async () => {
    await run();
    remote.byAccount = { ...remote.byAccount, beto: new Error('fora do ar') };
    expect((await run()).errors).toEqual(['fora do ar']);
    expect(tx('d2').kind).toBe('transfer');
  });

  it('só vale no mesmo dia ou no seguinte, e um lançamento não serve a dois', async () => {
    (remote.byAccount.beto as PluggyTransaction[]).push(
      p('b3', { amount: 3000, description: 'Pix recebido Ana Maria Souza', categoryId: '05000000' }),
      p('b4', { amount: 3000, description: 'Pix recebido Ana Maria Souza', categoryId: '05000000', date: '2026-11-20T15:00:00Z' }),
    );
    await run();
    expect(['b1', 'b3', 'b4'].map((id) => tx(id).kind).sort()).toEqual(['income', 'income', 'transfer']);
  });
});
