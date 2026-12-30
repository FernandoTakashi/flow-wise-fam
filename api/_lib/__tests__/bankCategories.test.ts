import { describe, expect, it } from 'vitest';
import { autoCategory, learnCategories, nextCategory, placeKey, type CategoryRef } from '../bankCategories.js';

const categories: CategoryRef[] = [
  ...['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Assinaturas', 'Vestuário', 'Outros', 'Lazer', 'Compras']
    .map((name) => ({ id: name, name, kind: 'expense' })),
  ...['Salário', 'Outras receitas'].map((name) => ({ id: name, name, kind: 'income' })),
];
const auto = (code: string | null, desc = 'X', kind = 'expense') => autoCategory(code, desc, kind, categories);

describe('autoCategory', () => {
  it.each([
    ['19010000', 'Transporte'], ['19050002', 'Transporte'], ['10000000', 'Alimentação'], ['11020000', 'Alimentação'],
    ['18020000', 'Saúde'], ['07030000', 'Saúde'], ['08000000', 'Compras'], ['08040000', 'Vestuário'],
    ['17030000', 'Compras'], ['17020002', 'Moradia'], ['07010002', 'Moradia'], ['07020002', 'Educação'],
    ['07040001', 'Lazer'], ['09000000', 'Assinaturas'], ['20000000', 'Outros'], ['05070000', 'Outros'], [null, 'Outros'],
  ])('%s → %s', (code, name) => { expect(auto(code)).toBe(name); });

  it('assinatura conhecida vale mais que a categoria errada do banco', () => {
    expect(auto('05000000', 'CLAUDE SUBSCRIPTION')).toBe('Assinaturas');
    expect(auto('07000000', 'HBO MAX')).toBe('Assinaturas');
  });
  it('receita usa categorias de receita; transferência fica sem', () => {
    expect(auto('05000000', 'Pix recebido Fulano', 'income')).toBe('Outras receitas');
    expect(auto('04000000', 'Pix', 'transfer')).toBeNull();
  });
  it('carteira sem a categoria equivalente nem "Outros" fica vazia', () => {
    expect(autoCategory('19010000', 'X', 'expense', [])).toBeNull();
  });
});

describe('placeKey', () => {
  it('parcelas do mesmo lugar têm a mesma chave', () => {
    expect(placeKey('LOJA EXEMPLO09/10')).toBe(placeKey('LOJA EXEMPLO10/10'));
  });
  it('descrição sem o nome do outro lado não vira regra', () => {
    expect(placeKey('Transferência enviada pelo Pix')).toBeNull();
    expect(placeKey('Transferência enviada pelo Pix|PESSOA EXEMPLO')).not.toBeNull();
  });
});

describe('nextCategory', () => {
  const m = { kind: 'expense', description: 'PADARIA X', date: '2026-12-10', pluggyCategoryId: '10000000' };
  const choice = (category_id: string, date: string, at: string) =>
    ({ description: 'PADARIA X', kind: 'expense', date, category_id, category_user_at: at });
  const row = (p = {}) => ({ category_id: null, category_user_at: null, recurrence_id: null, ...p });
  const none = learnCategories([]);

  it('novo ou vazio recebe a categoria do banco; já preenchido não muda', () => {
    expect(nextCategory(m, null, none, categories)).toBe('Alimentação');
    expect(nextCategory(m, row(), none, categories)).toBe('Alimentação');
    expect(nextCategory(m, row({ category_id: 'Compras' }), none, categories)).toBeUndefined();
  });
  it('nunca sobrescreve a escolha do usuário, nem quando ele deixou vazio', () => {
    const l = learnCategories([choice('Lazer', '2026-12-01', '2026-12-02T00:00:00Z')]);
    expect(nextCategory(m, row({ category_id: 'Compras', category_user_at: '2026-12-11T00:00:00Z' }), l, categories)).toBeUndefined();
    expect(nextCategory(m, row({ category_user_at: '2026-12-11T00:00:00Z' }), l, categories)).toBeUndefined();
  });
  it('a escolha vale dali em diante, e a mais recente ganha', () => {
    const l = learnCategories([
      choice('Compras', '2026-12-05', '2026-12-20T00:00:00Z'), choice('Lazer', '2026-12-01', '2026-12-02T00:00:00Z'),
    ]);
    expect(nextCategory(m, row({ category_id: 'Alimentação' }), l, categories)).toBe('Compras');
    expect(nextCategory({ ...m, date: '2026-12-03' }, row({ category_id: 'Alimentação' }), l, categories)).toBeUndefined();
  });
  it('a mesma resposta dada pra vários do lugar vale desde o primeiro', () => {
    const at = '2026-12-20T00:00:00Z';
    const l = learnCategories([choice('Compras', '2026-12-01', at), choice('Compras', '2026-12-15', at)]);
    expect(nextCategory(m, row({ category_id: 'Alimentação' }), l, categories)).toBe('Compras');
  });
  it('não mexe na categoria que veio do fixo; ignora regra de categoria arquivada', () => {
    const l = learnCategories([choice('Arquivada', '2026-12-01', '2026-12-02T00:00:00Z')]);
    expect(nextCategory(m, row({ category_id: 'Moradia', recurrence_id: 'r' }), none, categories)).toBeUndefined();
    expect(nextCategory(m, null, l, categories)).toBe('Alimentação');
  });
});

describe('categoria separada depois', () => {
  const cat = (name: string) => ({ id: name, name, kind: 'expense', archived: false });
  const before = [cat('Transporte'), cat('Compras')] as typeof categories;
  const after = [...before, cat('Combustível'), cat('Estacionamento'), cat('Uber')] as typeof categories;
  const m = (pluggyCategoryId: string) => ({ kind: 'expense', description: 'PARK CENTRO', date: '2026-12-10', pluggyCategoryId });
  const row = (category_id: string, p = {}) => ({ category_id, category_user_at: null, recurrence_id: null, ...p });
  const none = learnCategories([]);

  it('sem a categoria nova, tudo segue em Transporte', () => {
    for (const code of ['19010000', '19050001', '19050002', '19050003', '19020000']) expect(nextCategory(m(code), null, none, before)).toBe('Transporte');
  });
  it('com ela, o antigo sai de Transporte; metrô e pedágio ficam', () => {
    expect(nextCategory(m('19050002'), row('Transporte'), none, after)).toBe('Estacionamento');
    expect(nextCategory(m('19050001'), row('Transporte'), none, after)).toBe('Combustível');
    expect(nextCategory(m('19010000'), row('Transporte'), none, after)).toBe('Uber');
    expect(nextCategory(m('19020000'), row('Transporte'), none, after)).toBeUndefined();
    expect(nextCategory(m('19050003'), row('Transporte'), none, after)).toBeUndefined();
  });
  it('não mexe no que a pessoa escolheu, no que veio de fixo nem no que está em outra categoria', () => {
    expect(nextCategory(m('19050002'), row('Transporte', { category_user_at: '2026-12-11T00:00:00Z' }), none, after)).toBeUndefined();
    expect(nextCategory(m('19050002'), row('Transporte', { recurrence_id: 'r' }), none, after)).toBeUndefined();
    expect(nextCategory(m('19050002'), row('Compras'), none, after)).toBeUndefined();
  });
});
