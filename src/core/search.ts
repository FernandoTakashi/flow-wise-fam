// Perguntas soltas sobre os lançamentos ("quanto foi de Uber desde novembro?"). Parte da mesma
// lista de gastos das telas: estorno abate, dinheiro de outra pessoa fica fora e compra no
// cartão conta no mês da fatura.
import { isoParts, MONTHS_PT } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import type { Transaction, UUID } from '@/types';
import { WHO_JOINT, whoOf } from './members';
import { txName } from './names';
import { theirPart } from './others';
import { plain, topPlaces } from './places';
import { isCancelled } from './refunds';
import { incomeFilter, incomeTx, spendFilter, spendTx } from './spending';
import type { FinanceData } from './types';

export interface TxQuery {
  kind: 'expense' | 'income';
  /** yyyy-mm, os dois inclusive: o mês em que o lançamento conta */
  fromMonth?: string | null;
  toMonth?: string | null;
  /** yyyy-mm-dd, os dois inclusive: o dia da compra ou do Pix */
  fromDate?: string | null;
  toDate?: string | null;
  /** nomes de loja, pessoa ou conta fixa; basta um bater */
  texts?: string[];
  categoryId?: UUID | null;
  accountId?: UUID | null;
  /** id da pessoa da carteira ou WHO_JOINT */
  who?: string | null;
}

export interface TxFound {
  /** já com os estornos abatidos */
  cents: number;
  count: number;
  /** do mais novo pro mais antigo, sem as devoluções */
  txs: Transaction[];
  /** o mesmo com as devoluções, pra somar por grupo */
  all: Transaction[];
  /** o que bateu com a pergunta mas é dinheiro de gente de fora */
  othersCents: number;
}

const monthOf = (t: Pick<Transaction, 'refMonth' | 'refYear'>): string => `${t.refYear}-${String(t.refMonth).padStart(2, '0')}`;

export function searchTx(d: FinanceData, q: TxQuery): TxFound {
  const byId = new Map(d.transactions.map((t) => [t.id, t]));
  const fixoName = new Map(d.recurrences.map((r) => [r.id, r.description]));
  const who = whoOf(d.accounts);
  const wanted = (q.texts ?? []).map((s) => plain(s).split(/[^a-z0-9]+/).filter(Boolean)).filter((words) => words.length > 0);
  const words = (t: Transaction): string => plain([t.description, merchantName(t.description), txName(t), fixoName.get(t.recurrenceId ?? '') ?? ''].join(' '));
  const thisMonth = d.today.slice(0, 7);
  const openEnd = !q.toMonth && !q.toDate;

  const matches = (t: Transaction): boolean => {
    const month = monthOf(t);
    if (q.fromMonth && month < q.fromMonth) return false;
    if (q.toMonth && month > q.toMonth) return false;
    if (q.fromDate && t.date < q.fromDate) return false;
    if (q.toDate && t.date > q.toDate) return false;
    // sem fim, parcela de fatura que ainda vem não entra
    if (openEnd && month > thisMonth && t.date > d.today) return false;
    if (q.categoryId && t.categoryId !== q.categoryId) return false;
    if (q.accountId && t.accountId !== q.accountId) return false;
    if (q.who && who(t) !== q.who) return false;
    if (wanted.length === 0) return true;
    // "Estorno de compra" não diz a loja: vale o nome da compra
    const bought = t.refundOf ? byId.get(t.refundOf) : undefined;
    const text = `${words(t)} ${bought ? words(bought) : ''}`;
    return wanted.some((ws) => ws.every((w) => text.includes(w)));
  };

  const expense = q.kind === 'expense';
  const all = (expense ? spendTx : incomeTx)(d.transactions, d.accounts).filter(matches).sort((a, b) => b.date.localeCompare(a.date));
  const txs = all.filter((t) => t.amountCents > 0);
  const part = theirPart(d.accounts);
  const counts = (expense ? spendFilter : incomeFilter)(d.accounts);
  return {
    cents: all.reduce((s, t) => s + t.amountCents, 0),
    count: txs.filter((t) => !isCancelled(t)).length,
    txs, all,
    othersCents: d.transactions.filter((t) => counts(t) && matches(t)).reduce((s, t) => s + (part(t)?.cents ?? 0), 0),
  };
}

export type TxGroupBy = 'month' | 'category' | 'place' | 'account' | 'who';
export interface TxGroup { key: string; name: string; cents: number; count: number }

/** Mês na ordem do tempo; o resto do maior pro menor. */
export function groupTx(d: FinanceData, list: Transaction[], by: TxGroupBy): TxGroup[] {
  if (by === 'place') return topPlaces(list).map(({ key, name, cents, count }) => ({ key, name, cents, count }));
  const who = whoOf(d.accounts);
  const nameOf = (key: string): string => {
    if (by === 'month') { const { y, m } = isoParts(`${key}-01`); return `${MONTHS_PT[m].toLowerCase()} de ${y}`; }
    if (by === 'category') return d.categories.find((c) => c.id === key)?.name ?? 'Sem categoria';
    if (by === 'account') return d.accounts.find((a) => a.id === key)?.name ?? 'Outra conta';
    if (key === WHO_JOINT) return 'Em conjunto';
    return d.members.find((m) => m.userId === key)?.profile?.name ?? 'Sem dono';
  };
  const keyOf = (t: Transaction): string => (by === 'month' ? monthOf(t) : by === 'category' ? t.categoryId ?? '' : by === 'account' ? t.accountId : who(t));
  const groups = new Map<string, TxGroup>();
  for (const t of list) {
    const key = keyOf(t);
    const g = groups.get(key) ?? { key, name: nameOf(key), cents: 0, count: 0 };
    g.cents += t.amountCents;
    if (t.amountCents > 0 && !isCancelled(t)) g.count += 1;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => (by === 'month' ? a.key.localeCompare(b.key) : b.cents - a.cents));
}
