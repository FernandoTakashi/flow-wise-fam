// Open Finance — categoria automática dos lançamentos importados.
// A Pluggy manda uma categoria em todo lançamento; aqui ela vira uma das
// categorias da carteira. O usuário só muda se quiser: a escolha dele
// (transactions.category_user_at preenchido) nunca é sobrescrita e passa a
// valer pros próximos lançamentos do mesmo lugar.
import { normalizeDesc } from './text.js';

export interface CategoryRef { id: string; name: string; kind: string }

/** Prefixo do código da Pluggy → nomes aceitos na carteira. O prefixo mais longo ganha. */
const BY_CODE: [prefix: string, names: string[]][] = [
  ['01', ['Salário']],
  ['0701', ['Moradia']],            // internet, celular, telecom
  ['0702', ['Educação']],
  ['0703', ['Saúde']],              // academia, bem-estar
  ['0704', ['Lazer']],              // estádio, ingressos
  ['08', ['Compras']],
  ['0804', ['Vestuário']],
  ['09', ['Assinaturas']],
  ['10', ['Alimentação']],
  ['11', ['Alimentação']],
  ['12', ['Viagem', 'Lazer']],
  ['17', ['Moradia']],
  ['1703', ['Compras']],            // utensílios de casa
  ['18', ['Saúde']],
  ['19', ['Transporte']],
  // mais separado só pra quem criou a categoria; senão continua em Transporte
  ['1901', ['Uber', 'Uber e 99', 'Uber e táxi', 'Táxi', 'Transporte']],
  ['19050001', ['Combustível', 'Combustíveis', 'Gasolina', 'Transporte']],
  ['19050002', ['Estacionamento', 'Estacionamentos', 'Transporte']],
  ['21', ['Lazer']],
];
const FALLBACK = { expense: 'Outros', income: 'Outras receitas' } as const;

// a Pluggy erra a categoria destes com frequência (vêm como "transferência"/"serviços")
const SUBSCRIPTION = /\b(ANTHROPIC|CLAUDE|OPENAI|CHATGPT|NETFLIX|SPOTIFY|HBO|DISNEY|YOUTUBE|PRIME VIDEO)\b/;

/** Dinheiro entre contas da própria pessoa ou aplicação/resgate: não é gasto nem receita. */
export const isOwnMoneyMove = (categoryId: string | null | undefined): boolean =>
  /^0[34]/.test(categoryId ?? '');

/**
 * Aplicação ou resgate no extrato da conta. Fica de fora o que não é decisão de
 * guardar: aplicação automática (0301, o dinheiro segue disponível no saldo) e
 * rendimento creditado (0306 ou pela descrição).
 */
export const isInvestMove = (categoryId: string | null | undefined, description: string): boolean =>
  /^03(?!01|06)/.test(categoryId ?? '') && !/\b(RENTAB|REND|RENDIMENTOS?|JUROS|DIVIDENDOS?)\b/.test(normalizeDesc(description));

const namesFor = (code: string): string[] =>
  BY_CODE.filter(([p]) => code.startsWith(p)).sort((a, b) => b[0].length - a[0].length)[0]?.[1] ?? [];

/** A categoria geral da carteira e as mais específicas que a pessoa criou a partir dela. */
export function specificOf(general: string, categories: CategoryRef[]): { generalId: string | null; specificIds: string[] } {
  const idsOf = (names: string[]) => {
    const wanted = new Set(names.map(normalizeDesc));
    return categories.filter((c) => c.kind === 'expense' && wanted.has(normalizeDesc(c.name))).map((c) => c.id);
  };
  const names = BY_CODE.filter(([, n]) => n.length > 1 && n[n.length - 1] === general).flatMap(([, n]) => n.slice(0, -1));
  return { generalId: idsOf([general])[0] ?? null, specificIds: idsOf(names) };
}

/** Categoria da carteira pra um lançamento da Pluggy (null = carteira sem categoria equivalente). */
export function autoCategory(
  pluggyCategoryId: string | null | undefined, description: string, kind: string, categories: CategoryRef[],
): string | null {
  if (kind !== 'expense' && kind !== 'income') return null;
  const find = (name: string) =>
    categories.find((c) => c.kind === kind && normalizeDesc(c.name) === normalizeDesc(name))?.id ?? null;

  if (kind === 'expense' && SUBSCRIPTION.test(normalizeDesc(description))) {
    const id = find('Assinaturas');
    if (id) return id;
  }
  for (const n of namesFor(pluggyCategoryId ?? '')) {
    const id = find(n);
    if (id) return id;
  }
  return find(FALLBACK[kind]);
}

// descrição sem o nome do outro lado ("Transferência enviada pelo Pix"): não identifica um lugar
const GENERIC = new Set(('PIX TRANSFERENCIA ENVIADO ENVIADA RECEBIDO RECEBIDA PELO PELA PAGAMENTO DE DO DA COM EM QR CODE '
  + 'BOLETO COMPRA DEBITO CREDITO CONTA AUTOMATICO EFETUADO TED DOC').split(' '));

/** Identidade do lugar/pessoa: descrição normalizada (parcela e números somem). Null = genérica demais. */
export function placeKey(description: string): string | null {
  const key = normalizeDesc(description);
  return key.split(' ').some((w) => w.length > 2 && !GENERIC.has(w)) ? key : null;
}

export interface UserChoice { description: string; kind: string; date: string; category_id: string; category_user_at: string }
export type LearnedCategories = Map<string, { categoryId: string; fromDate: string }>;

/** Regras aprendidas: a escolha mais recente do usuário pra cada lugar. */
export function learnCategories(choices: UserChoice[]): LearnedCategories {
  const out: LearnedCategories = new Map();
  for (const c of [...choices].sort((a, b) => Date.parse(a.category_user_at) - Date.parse(b.category_user_at))) {
    const key = placeKey(c.description);
    if (!key) continue;
    // a mesma resposta dada pra vários lançamentos do lugar vale desde o primeiro deles
    const before = out.get(`${c.kind}:${key}`);
    const fromDate = before?.categoryId === c.category_id && before.fromDate < c.date ? before.fromDate : c.date;
    out.set(`${c.kind}:${key}`, { categoryId: c.category_id, fromDate });
  }
  return out;
}

export interface CategorizedRow {
  category_id: string | null; category_user_at: string | null; recurrence_id: string | null;
}

/**
 * Categoria que o lançamento deve receber agora, ou undefined pra não mexer.
 * Ordem: escolha do usuário / fixo (não mexe) → regra aprendida, do
 * lançamento corrigido em diante → categoria da Pluggy, se estiver vazio ou na
 * geral que a pessoa separou depois (Transporte → Estacionamento).
 */
export function nextCategory(
  m: { kind: string; description: string; date: string; pluggyCategoryId: string | null },
  row: CategorizedRow | null, learned: LearnedCategories, categories: CategoryRef[],
): string | null | undefined {
  if (m.kind !== 'expense' && m.kind !== 'income') return undefined;
  if (row?.category_user_at) return undefined;
  if (row?.recurrence_id && row.category_id) return undefined;
  const key = placeKey(m.description);
  const rule = key ? learned.get(`${m.kind}:${key}`) : undefined;
  if (rule && m.date >= rule.fromDate && categories.some((c) => c.id === rule.categoryId)) return rule.categoryId;
  const auto = autoCategory(m.pluggyCategoryId, m.description, m.kind, categories);
  if (!row?.category_id) return auto;
  const now = categories.find((c) => c.id === row.category_id);
  const general = namesFor(m.pluggyCategoryId ?? '').slice(1).pop();
  return auto && auto !== now?.id && now && general && normalizeDesc(now.name) === normalizeDesc(general) ? auto : undefined;
}
