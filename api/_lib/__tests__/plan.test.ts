import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fakeDb.js';

let tables: Record<string, Row[]>;
vi.mock('../supabaseAdmin.js', () => ({ admin: () => fakeDb(tables) }));

import { buildWalletContext, labelsOf } from '../context.js';
import { categorizeEntries } from '../finance.js';
import { insightsFor } from '../insights.js';
import { categoryByShortId, classifyMessage, everydayAlert, loadFinance, looseOf, planMessage } from '../plan.js';

const W = 'w';
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [OUTROS, SAUDE, COMPRAS, SALARIO] = [1, 2, 3, 4].map(uuid);
let n = 100;
const tx = (o: Row): Row => {
  n += 1;
  return {
    id: uuid(n), wallet_id: W, account_id: 'itau', kind: 'expense', amount_cents: 1000, date: '2026-06-10', ref_month: 6, ref_year: 2026,
    status: 'cleared', description: 'Loja <X>', category_id: COMPRAS, category_user_at: null, recurrence_id: null, transfer_credit: false, source: 'import', ...o,
  };
};
const setup = (transactions: Row[]) => {
  tables = {
    accounts: [{ id: 'itau', wallet_id: W, name: 'Itaú', kind: 'checking', opening_balance_cents: 0, archived: false }],
    categories: [[OUTROS, 'Outros'], [SAUDE, 'Saúde'], [COMPRAS, 'Compras'], [SALARIO, 'Salário', 'income']]
      .map(([id, name, kind = 'expense']) => ({ id, wallet_id: W, name, kind, archived: false })),
    transactions: [tx({ kind: 'income', amount_cents: 1000000, category_id: SALARIO, description: 'Salário' }), ...transactions],
    recurrences: [{ id: 'sal', wallet_id: W, description: 'Salário', kind: 'income', amount_cents: 1000000, day: 5, start_date: '2026-07-01', end_date: null, active: true, frequency: 'monthly' }, { id: 'alu', wallet_id: W, description: 'Aluguel', kind: 'expense', amount_cents: 200000, day: 20, start_date: '2026-01-01', end_date: null, active: true, frequency: 'monthly' }],
    notification_log: [],
  };
};
const context = (d: Awaited<ReturnType<typeof loadFinance>>) => buildWalletContext(d, labelsOf(d));
const load = (today = '2026-06-10') => loadFinance(W, today);
const callbacks = (m: { buttons?: { callback_data: string }[][] } | null) => (m?.buttons ?? []).flat().map((b) => b.callback_data);

beforeEach(() => setup([]));

describe('planMessage', () => {
  it('diz quanto ainda dá para gastar e os três tetos, com o nome das coisas escapado', async () => {
    setup([tx({ amount_cents: 50000 }), tx({ category_id: OUTROS, description: 'Barbearia Azul', amount_cents: 6000 })]);
    const m = planMessage(await load());
    expect(m?.text).toContain('R$ 2.440,00'.replace(' ', '\u00a0'));
    expect(m?.text).toContain('Contas fixas: <b>20%</b>');
    expect(m?.text).not.toContain('<X>');
    expect(callbacks(m)).toEqual(['catgo']);
  });

  it('carteira sem movimento não gera resumo', async () => {
    tables = {};
    expect(planMessage(await load())).toBeNull();
  });
});

describe('categorizar pelos botões', () => {
  it('pergunta do maior pro menor, cabe nos 64 bytes e a resposta vale pro lugar todo', async () => {
    const [big, a, b] = [
      tx({ category_id: OUTROS, description: 'Transferência enviada pelo Pix', amount_cents: 90000 }),
      tx({ category_id: OUTROS, description: 'Barbearia Azul', amount_cents: 6000 }),
      tx({ category_id: OUTROS, description: 'Barbearia Azul', amount_cents: 6000, date: '2026-05-10', ref_month: 5 }),
    ];
    setup([a, big, b]);
    const d = await load();
    const first = classifyMessage(d, 5, 2026);
    expect(callbacks(first)).toContain(`cat:${big.id}:${SAUDE.slice(0, 8)}`);
    expect(Math.max(...callbacks(first).map((c) => c.length))).toBeLessThanOrEqual(64);

    const next = classifyMessage(d, 5, 2026, looseOf(d, String(big.id))!.index + 1);
    expect(next?.buttons?.[0][0]).toEqual({ text: 'Saúde (palpite)', callback_data: `cat:${a.id}:${SAUDE.slice(0, 8)}` });

    const at = looseOf(d, String(a.id))!;
    await categorizeEntries(W, at.group.ids, categoryByShortId(d, SAUDE.slice(0, 8))!.id);
    expect([a, b].map((t) => tables.transactions.find((r) => r.id === t.id)?.category_id)).toEqual([SAUDE, SAUDE]);
    const after = await load();
    expect(looseOf(after, String(a.id))).toBeNull();
    expect(looseOf(after, String(big.id))?.index).toBe(0);
  });

  it('"Outros" escolhido não volta a ser perguntado, e categoria de outra carteira é recusada', async () => {
    const a = tx({ category_id: OUTROS, description: 'Barbearia Azul', amount_cents: 6000 });
    setup([a]);
    await categorizeEntries(W, [String(a.id)], OUTROS);
    expect(classifyMessage(await load(), 5, 2026)).toBeNull();
    await expect(categorizeEntries('outra', [String(a.id)], SAUDE)).rejects.toThrow('Categoria não encontrada');
  });
});

describe('avisos por conta própria', () => {
  const at = (cents: number) => setup([tx({ amount_cents: cents })]);
  const run = (today: string) => insightsFor(fakeDb(tables), W, today);

  it('avisa uma vez perto do teto e uma vez quando passa', async () => {
    at(100000);
    expect(everydayAlert(await load())).toBeNull();
    at(250000);
    expect((await run('2026-06-10')).map((m) => m.text)).toEqual([expect.stringContaining('83%')]);
    expect(await run('2026-06-11')).toEqual([]);
    tables.transactions.push(tx({ amount_cents: 100000 }));
    expect((await run('2026-06-12')).map((m) => m.text)).toEqual([expect.stringContaining('passou do teto')]);
    expect(await run('2026-06-13')).toEqual([]);
  });

  it('avisa quando o dinheiro das contas já está comprometido, mesmo dentro do orçamento', async () => {
    setup([tx({ amount_cents: 100000 })]);
    tables.accounts[0].opening_balance_cents = -800000;
    const [m] = await run('2026-06-10');
    expect(m.text).toContain('já está todo comprometido');
    expect(context(await load()).orcamento.aindaPodeGastar).toContain('-');
  });

  it('segunda-feira vai só o resumo, uma vez, mesmo com o teto estourado', async () => {
    at(400000);
    const first = await run('2026-06-15');
    expect(first).toHaveLength(1);
    expect(first[0].text).toContain('Como está junho');
    expect(await run('2026-06-15')).toEqual([]);
    expect(await run('2026-06-16')).toEqual([]);
  });

  it('se não dá pra registrar, não manda: melhor faltar um aviso do que repetir todo dia', async () => {
    at(400000);
    const db = fakeDb(tables);
    const broken = { from: (name: string) => {
      const q = db.from(name) as unknown as Record<string, unknown>;
      return name === 'notification_log' ? { ...q, insert: async () => ({ error: new Error('not null') }) } : q;
    } } as unknown as typeof db;
    await expect(insightsFor(broken, W, '2026-06-10')).rejects.toThrow('not null');
  });
});

describe('buildWalletContext', () => {
  it('leva pro bot os números da tela', async () => {
    setup([tx({ amount_cents: 50000 })]);
    const c = context(await load());
    expect(c.orcamento.aindaPodeGastar).toMatch(/2\.500,00/);
    expect(c.contasFixasDoMes).toMatchObject([{ nome: 'Aluguel', tipo: 'saída', dia: 20, situacao: 'em aberto' }]);
    expect(c.proximosMeses[0]).toMatchObject({ mes: 'julho de 2026' });
    expect(c.contas[0].saldo).toMatch(/9\.500,00/);
  });
});
