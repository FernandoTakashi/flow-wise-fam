// As ferramentas que a Carolina usa pra responder. O modelo só escolhe o que procurar: quem
// soma, compara e formata é o código, com as mesmas regras das telas.
import type Anthropic from '@anthropic-ai/sdk';
import {
  groupTx, isCancelled, searchTx, txName, type FinanceData, type TxGroupBy, type TxQuery,
} from './core.generated.js';
import type { Labels } from './context.js';
import { formatBRL } from './shared.js';

const MAX_TXS = 12;
const MAX_GROUPS = 15;
const JOINT = 'em conjunto';
const GROUPS: Record<string, TxGroupBy> = { mes: 'month', categoria: 'category', lugar: 'place', conta: 'account', pessoa: 'who' };
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export const SEARCH = 'buscar_lancamentos';
export const PAY = 'marcar_conta_paga';
export const CREATE = 'cadastrar_conta_fixa';

/** enum vazio é recusado pela API: sem opções, o campo nem existe */
const oneOf = (names: Iterable<string>, description: string) => {
  const list = [...names];
  return list.length > 0 ? { type: 'string', enum: list, description } : null;
};
const props = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

export function toolsFor(l: Labels): Anthropic.Tool[] {
  const openFixos = [...l.fixos].filter(([, o]) => o.status !== 'paid').map(([name]) => name);
  const tools: Anthropic.Tool[] = [{
    name: SEARCH,
    description: 'Procura e soma os lançamentos da carteira. Use para qualquer pergunta sobre quanto se gastou ou recebeu, onde, quando, com que frequência, '
      + 'e para comparar períodos (agrupar por mês). O total já vem somado, com os estornos abatidos e sem o dinheiro de outras pessoas.',
    input_schema: {
      type: 'object',
      properties: props({
        tipo: { type: 'string', enum: ['gasto', 'entrada'] },
        mes_de: { type: 'string', description: 'aaaa-mm. Para perguntas por mês: compra no cartão conta no mês da fatura, igual no app.' },
        mes_ate: { type: 'string', description: 'aaaa-mm, inclusive.' },
        dia_de: { type: 'string', description: 'aaaa-mm-dd. Só para perguntas por dia ou semana ("ontem", "últimos 7 dias").' },
        dia_ate: { type: 'string', description: 'aaaa-mm-dd, inclusive.' },
        nomes: {
          type: 'array', items: { type: 'string' },
          description: 'Loja, pessoa ou conta fixa; basta um bater com parte do nome. Mande variações quando ajudar: ["drogaria", "drogasil", "farmacia"]. Para um tipo de gasto que é uma categoria, use categoria.',
        },
        categoria: oneOf(l.categories.keys(), 'Só se a pergunta for sobre a categoria.'),
        conta: oneOf(l.accounts.keys(), 'Conta ou cartão, só se a pessoa citar.'),
        pessoa: oneOf([...l.members.keys(), JOINT], 'Quem gastou, só se a pessoa citar.'),
        agrupar: { type: 'string', enum: Object.keys(GROUPS), description: 'Divide o total em partes. "Onde gastei mais" = lugar ou categoria.' },
        ordem: { type: 'string', enum: ['recentes', 'maiores'], description: 'Ordem da lista de lançamentos. Padrão: recentes.' },
      }),
      required: ['tipo'],
    },
  }];
  if (openFixos.length > 0) {
    tools.push({
      name: PAY,
      description: 'Diz que uma conta fixa deste mês já foi paga ou recebida ("paguei o aluguel"). Só quando a pessoa afirmar isso, nunca em perguntas. Não serve para fatura de cartão.',
      input_schema: {
        type: 'object',
        properties: { conta_fixa: { type: 'string', enum: openFixos }, valor: { type: 'number', description: 'Em reais, se a pessoa disser.' }, dia: { type: 'string', description: 'aaaa-mm-dd, se a pessoa disser.' } },
        required: ['conta_fixa'],
      },
    });
  }
  tools.push({
    name: CREATE,
    description: 'Prepara o cadastro de uma conta que se repete todo mês ("cadastra academia 89,90 todo dia 10"). A pessoa ainda confirma num botão. Não serve para um gasto que aconteceu uma vez.',
    input_schema: {
      type: 'object',
      properties: props({
        descricao: { type: 'string' }, tipo: { type: 'string', enum: ['saida', 'entrada'] }, valor: { type: 'number', description: 'Em reais.' },
        dia: { type: 'integer', description: '1 a 31; 0 = último dia do mês.' },
        conta: oneOf(l.accounts.keys(), 'De onde sai ou onde entra, se a pessoa citar.'), categoria: oneOf(l.categories.keys(), 'Se der para saber.'),
      }),
      required: ['descricao', 'tipo', 'valor', 'dia'],
    },
  });
  return tools;
}

type Input = Record<string, unknown>;
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const matching = (v: unknown, re: RegExp, field: string): string | null => {
  const s = text(v);
  if (s && !re.test(s)) throw new Error(`${field} fora do formato.`);
  return s;
};
const pick = <T>(map: Map<string, T>, v: unknown, field: string): T | null => {
  const name = text(v);
  if (!name) return null;
  const found = map.get(name);
  if (!found) throw new Error(`${field} "${name}" não existe na carteira.`);
  return found;
};

const monthIndex = (key: string): number => Number(key.slice(0, 4)) * 12 + Number(key.slice(5));

export function runSearch(d: FinanceData, l: Labels, input: Input): Record<string, unknown> {
  const who = text(input.pessoa);
  const texts = Array.isArray(input.nomes) ? input.nomes.flatMap((n) => text(n) ?? []) : [];
  const q: TxQuery = {
    kind: input.tipo === 'entrada' ? 'income' : 'expense',
    fromMonth: matching(input.mes_de, MONTH, 'mes_de'), toMonth: matching(input.mes_ate, MONTH, 'mes_ate'),
    fromDate: matching(input.dia_de, DAY, 'dia_de'), toDate: matching(input.dia_ate, DAY, 'dia_ate'),
    texts, categoryId: pick(l.categories, input.categoria, 'categoria')?.id ?? null, accountId: pick(l.accounts, input.conta, 'conta')?.id ?? null,
    who: who === JOINT ? 'joint' : pick(l.members, who, 'pessoa')?.userId ?? null,
  };
  const found = searchTx(d, q);
  const by = GROUPS[text(input.agrupar) ?? ''];
  const accountName = new Map([...l.accounts].map(([name, a]) => [a.id, name]));
  const categoryName = new Map([...l.categories].map(([name, c]) => [c.id, name]));
  const groups = by ? groupTx(d, found.all, by) : [];
  const listed = input.ordem === 'maiores' ? [...found.txs].sort((a, b) => b.amountCents - a.amountCents) : found.txs;
  // média só de meses que já acabaram, contando os que ficaram zerados no meio
  const closed = by === 'month' ? groups.filter((g) => g.key < d.today.slice(0, 7)) : [];
  const months = closed.length > 1 ? monthIndex(closed.at(-1)!.key) - monthIndex(closed[0].key) + 1 : 0;
  const sameName = [...l.categories.keys()].find((c) => texts.some((t) => t.toLowerCase() === c.toLowerCase()));

  return {
    total: formatBRL(found.cents),
    quantidade: found.count,
    ...(by ? {
      grupos: groups.slice(0, MAX_GROUPS).map((g, i) => ({
        nome: by === 'account' ? accountName.get(g.key) ?? g.name : g.name, valor: formatBRL(g.cents), quantidade: g.count,
        ...(by === 'month' && i > 0 ? { diferencaDoAnterior: `${g.cents >= groups[i - 1].cents ? '+' : '-'}${formatBRL(Math.abs(g.cents - groups[i - 1].cents))}` } : {}),
        ...(by === 'month' && g.key === d.today.slice(0, 7) ? { mesAindaNaoAcabou: true } : {}),
      })),
      ...(groups.length > MAX_GROUPS ? { outrosGrupos: groups.length - MAX_GROUPS } : {}),
    } : {}),
    ...(months > 0 ? { mediaPorMes: `${formatBRL(Math.round(closed.reduce((s, g) => s + g.cents, 0) / months))} nos ${months} meses que já acabaram` } : {}),
    lancamentos: listed.slice(0, MAX_TXS).map((t) => ({
      dia: t.date, nome: txName(t), valor: formatBRL(t.amountCents), conta: accountName.get(t.accountId) ?? null,
      categoria: categoryName.get(t.categoryId ?? '') ?? null,
      ...((t.installmentOf ?? 0) > 1 ? { parcela: `${t.installmentNo} de ${t.installmentOf}` } : {}),
      ...(isCancelled(t) ? { cancelada: true } : {}),
    })),
    ...(listed.length > MAX_TXS ? { naoListados: listed.length - MAX_TXS } : {}),
    ...(found.othersCents > 0 ? { foraDaConta: `${formatBRL(found.othersCents)} foram com dinheiro de outra pessoa e não estão no total` } : {}),
    ...(sameName && !q.categoryId ? { dica: `"${sameName}" também é uma categoria; se a pergunta é sobre o tipo de gasto, busque por categoria.` } : {}),
  };
}

const cents = (v: unknown): number | null => {
  const n = typeof v === 'number' ? Math.round(v * 100) : 0;
  return Number.isFinite(n) && n > 0 ? n : null;
};

export interface BotFixo {
  description: string; kind: 'income' | 'expense'; amountCents: number; day: number; accountId: string | null; categoryId: string | null;
}

export function readPay(l: Labels, input: Input): { recurrenceId: string; amountCents: number | null; paidOnISO: string | null } {
  const fixo = pick(l.fixos, input.conta_fixa, 'conta fixa');
  if (!fixo) throw new Error('Faltou dizer qual conta fixa.');
  return { recurrenceId: fixo.recurrence.id, amountCents: cents(input.valor), paidOnISO: matching(input.dia, DAY, 'dia') };
}

export function readCreate(l: Labels, input: Input): BotFixo {
  const amountCents = cents(input.valor);
  const description = text(input.descricao)?.slice(0, 80);
  if (!description || !amountCents) throw new Error('Faltou o nome ou o valor.');
  const kind = input.tipo === 'entrada' ? 'income' : 'expense';
  const account = pick(l.accounts, input.conta, 'conta');
  const category = pick(l.categories, input.categoria, 'categoria');
  return {
    description, kind, amountCents, day: Math.min(Math.max(Math.trunc(Number(input.dia) || 0), 0), 31),
    // entrada nunca cai na fatura de um cartão
    accountId: account && !(kind === 'income' && account.kind === 'card') ? account.id : null,
    categoryId: category?.kind === kind ? category.id : null,
  };
}
