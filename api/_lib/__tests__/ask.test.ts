import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, type Row } from './fakeDb.js';

let tables: Record<string, Row[]>;
const create = vi.fn();
vi.mock('../supabaseAdmin.js', () => ({ admin: () => fakeDb(tables) }));
vi.mock('@anthropic-ai/sdk', () => ({ default: class { messages = { create }; } }));

import { CREATE, PAY, runSearch, SEARCH, toolsFor } from '../ask.js';
import { bankWarning } from '../bankHealth.js';
import { interpret } from '../brain.js';
import { labelsOf } from '../context.js';
import { loadFinance } from '../plan.js';

const W = 'w';
const TODAY = '2026-06-10';
const tx = (id: string, o: Row): Row => ({
  id, wallet_id: W, account_id: 'itau', kind: 'expense', amount_cents: 1000, date: '2026-06-05', ref_month: 6, ref_year: 2026, status: 'cleared',
  description: 'UBER *TRIP', category_id: 'tra', source: 'import', transfer_credit: false, ...o,
});
beforeEach(() => {
  create.mockReset();
  vi.stubEnv('ANTHROPIC_API_KEY', 'teste');
  tables = {
    accounts: [{ id: 'itau', wallet_id: W, name: 'Itaú', kind: 'checking', opening_balance_cents: 0, archived: false }],
    categories: [{ id: 'tra', wallet_id: W, name: 'Transporte', kind: 'expense', archived: false }],
    recurrences: [{ id: 'alu', wallet_id: W, description: 'Aluguel', kind: 'expense', amount_cents: 200000, day: 20, start_date: '2026-01-01', end_date: null, active: true, frequency: 'monthly' }],
    transactions: [tx('a', { amount_cents: 2500 }), tx('b', { amount_cents: 1500, date: '2026-05-05', ref_month: 5 })],
    notification_log: [], bank_connections: [], bank_accounts: [], pluggy_credentials: [],
  };
});
const load = () => loadFinance(W, TODAY);
const call = (name: string, input: Row) => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't', name, input }] });
const say = (text: string) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });

describe('interpret', () => {
  it('a busca é somada aqui e volta pro modelo responder', async () => {
    create.mockResolvedValueOnce(call(SEARCH, { tipo: 'gasto', nomes: ['uber'], mes_de: '2026-05', agrupar: 'mes' })).mockResolvedValueOnce(say('Foram R$ 40,00.'));
    expect(await interpret('quanto foi de Uber desde maio?', await load(), [{ q: 'oi', a: 'Oi!' }])).toEqual({ intent: 'reply', text: 'Foram R$ 40,00.' });
    const { messages } = create.mock.calls[1][0];
    const result = JSON.parse(messages.at(-1).content[0].content);
    expect(result).toMatchObject({ quantidade: 2, grupos: [{ nome: 'maio de 2026' }, { nome: 'junho de 2026', mesAindaNaoAcabou: true }] });
    expect(result.total).toMatch(/40,00/);
    expect(result.grupos[1].diferencaDoAnterior).toMatch(/^\+.*10,00/);
    // o raciocínio volta inteiro, senão a API recusa
    expect(messages.at(-2).content[0].type).toBe('thinking');
    expect(messages.slice(0, 3).map((m: Row) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
  it('conta fixa paga e cadastro viram ação; nome que não existe volta como erro pro modelo', async () => {
    create.mockResolvedValueOnce(call(PAY, { conta_fixa: 'Luz' })).mockResolvedValueOnce(call(PAY, { conta_fixa: 'Aluguel', valor: 2100.5 }));
    expect(await interpret('paguei o aluguel, 2100,50', await load())).toEqual({ intent: 'pagar_fixo', recurrenceId: 'alu', amountCents: 210050, paidOnISO: null });
    expect(create.mock.calls[1][0].messages.at(-1).content[0]).toMatchObject({ is_error: true });
    create.mockResolvedValueOnce(call(CREATE, { descricao: 'Academia', tipo: 'saida', valor: 89.9, dia: 10, categoria: 'Transporte' }));
    expect(await interpret('cadastra academia', await load())).toMatchObject({ intent: 'criar_fixo', fixo: { amountCents: 8990, day: 10, categoryId: 'tra' } });
  });
  it('sem chave, recusado, cortado ou em círculos: falha sem inventar resposta', async () => {
    create.mockResolvedValueOnce({ stop_reason: 'refusal', content: [] });
    expect(await interpret('oi', await load())).toEqual({ intent: 'falhou' });
    create.mockResolvedValueOnce({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'Foram R$' }] });
    expect(await interpret('oi', await load())).toEqual({ intent: 'falhou' });
    create.mockResolvedValue(call(SEARCH, { tipo: 'gasto' }));
    expect(await interpret('oi', await load())).toEqual({ intent: 'falhou' });
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    expect(await interpret('oi', await load())).toEqual({ intent: 'falhou' });
  });
  it('nenhuma ferramenta lança gasto, e carteira vazia não gera lista de opções vazia', async () => {
    expect(toolsFor(labelsOf(await load())).map((t) => t.name)).toEqual([SEARCH, PAY, CREATE]);
    tables = {};
    expect(JSON.stringify(toolsFor(labelsOf(await load())))).not.toContain('"enum":[]');
  });
  it('média por mês conta o mês zerado no meio e deixa o atual de fora', async () => {
    tables.transactions.push(tx('c', { amount_cents: 4500, date: '2026-03-05', ref_month: 3 }));
    const d = await load();
    expect(runSearch(d, labelsOf(d), { tipo: 'gasto', agrupar: 'mes' }).mediaPorMes).toMatch(/20,00 nos 3 meses/);
  });
  it('data torta é erro, não uma busca sem período', async () => {
    const d = await load();
    expect(() => runSearch(d, labelsOf(d), { tipo: 'gasto', mes_de: 'maio' })).toThrow('mes_de');
  });
});

describe('bankWarning', () => {
  const now = new Date('2026-06-10T11:00:00Z');
  const conn = (o: Row = {}): Row => ({ id: 'conn1234-x', wallet_id: W, status: 'UPDATED', consent_expires_at: null, last_synced_at: '2026-06-10T03:00:00Z', created_by: null, credential_id: 'cred', ...o });
  const run = async (o: { today?: string; refused?: string[] } = {}) => bankWarning(fakeDb(tables), W, await loadFinance(W, o.today ?? TODAY), new Set(o.refused), now);
  beforeEach(() => {
    tables.bank_connections = [conn()];
    tables.bank_accounts = [{ connection_id: 'conn1234-x', account_id: 'itau', wallet_id: W, name: 'ITAU UNIBANCO' }];
    tables.pluggy_credentials = [{ id: 'cred', updated_at: '2026-06-01T00:00:00Z' }];
  });
  it('tudo em dia não manda nada', async () => {
    expect(await run()).toBeNull();
    tables.bank_connections = [conn({ status: 'UPDATING' })];
    expect(await run()).toBeNull();
  });
  it('avisa uma vez e só repete depois de uma semana; problema novo avisa na hora', async () => {
    tables.bank_connections = [conn({ status: 'LOGIN_ERROR' })];
    expect((await run())?.text).toMatch(/<b>Itaú<\/b>: A autorização venceu/);
    expect(await run({ today: '2026-06-11' })).toBeNull();
    expect((await run({ today: '2026-06-12', refused: ['conn1234-x'] }))?.text).toContain('recusada');
    expect((await run({ today: '2026-06-17' }))?.text).toContain('A autorização venceu');
  });
  it('autorização e chave perto de vencer, só nos últimos 15 dias', async () => {
    tables.bank_connections = [conn({ consent_expires_at: '2026-07-01T00:00:00Z' })];
    expect(await run()).toBeNull();
    tables.bank_connections = [conn({ consent_expires_at: '2026-06-20T12:00:00Z' })];
    tables.pluggy_credentials[0].updated_at = '2025-12-22T00:00:00Z';
    const m = await run();
    expect(m?.text).toContain('A autorização vence em 10 dias');
    expect(m?.text).toContain('A chave de acesso vence em 10 dias');
  });
});
