// O orçamento e as dicas em mensagens do Telegram. As contas são as mesmas do app: tudo sai
// de src/core pelo arquivo gerado.
import {
  advice, available, availableText, categoriesFor, computeBudget, looseCents, looseSpending, toFinanceData,
  type BudgetSummary, type FinanceData, type LooseGroup,
} from './core.generated.js';
import { formatBRL, isoParts } from './shared.js';
import { loadSnapshot } from './snapshot.js';
import { admin } from './supabaseAdmin.js';
import { escapeHtml, type InlineButton } from './telegram.js';

export interface BotMessage { text: string; buttons?: InlineButton[][] }

export const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const TIPS = 3;
/** a partir daqui já vale avisar que o dia a dia está acabando */
const NEAR = 0.8;
/** no callback_data cabem 64 bytes: a categoria vai só com o começo do id */
const SHORT_ID = 8;

export async function loadFinance(walletId: string, todayISO: string): Promise<FinanceData> {
  return toFinanceData(await loadSnapshot(admin(), walletId), todayISO);
}

const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((Math.max(0, part) / whole) * 100) : 0);
const countOf = (list: LooseGroup[]): number => list.reduce((s, g) => s + g.txs.length, 0);

/** Quanto dá para gastar de verdade: o menor entre o que sobra nas contas e o que cabe no orçamento. */
function spendLine(d: FinanceData, b: BudgetSummary): { ok: boolean; line: string; byCash: boolean } {
  const { y, m } = isoParts(d.today);
  const a = available(d, m, y, b)!;
  const say = availableText(a, d.today);
  return { ok: say.ok, line: `<b>${say.title}.</b> ${say.text}`, byCash: a.by === 'cash' };
}

/** Resumo do mês: quanto ainda dá para gastar, os três tetos e o que fazer. Null se a carteira está vazia. */
export function planMessage(d: FinanceData): BotMessage | null {
  const { y, m } = isoParts(d.today);
  const b = computeBudget(d, m, y);
  if (b.incomeCents <= 0 && b.everydayCents <= 0 && b.billsCents <= 0) return null;

  const lines = [`<b>Como está ${MES[m]}</b>`];
  if (b.incomeCents > 0) {
    lines.push(
      spendLine(d, b).line, '',
      `Contas fixas: <b>${pct(b.billsCents, b.fixedBaseCents)}%</b> das entradas fixas, o teto é 50%`,
      `Dia a dia: <b>${pct(b.everydayCents, b.incomeCents)}%</b> do que entrou, o teto é 30%`,
      `Guardado: <b>${pct(b.investedThisMonthCents, b.incomeCents)}%</b>, a meta é ${pct(b.saveTargetCents, b.incomeCents)}%`,
    );
  } else {
    lines.push(`Já foram <b>${formatBRL(b.everydayCents)}</b> no dia a dia. Nenhuma entrada em ${MES[m]} ainda.`);
  }
  const tips = advice(d, b).slice(0, TIPS);
  if (tips.length > 0) lines.push('', '<b>O que dá para fazer</b>');
  tips.forEach((t, i) => lines.push(...(i > 0 ? [''] : []), escapeHtml(t.title), `<i>${escapeHtml(t.text)}</i>`));

  const n = countOf(looseSpending(d, m, y));
  return { text: lines.join('\n'), buttons: n > 0 ? [[{ text: n === 1 ? 'Dizer o que foi 1 gasto' : `Dizer o que foram ${n} gastos`, callback_data: 'catgo' }]] : undefined };
}

export type AlertKind = 'everyday80' | 'everyday100';

/** Aviso de que o dinheiro para gastar está acabando ou acabou, nas contas ou no orçamento. */
export function everydayAlert(d: FinanceData): { kind: AlertKind; text: string } | null {
  const { y, m } = isoParts(d.today);
  const b = computeBudget(d, m, y);
  if (b.incomeCents <= 0) return null;
  const { ok, line, byCash } = spendLine(d, b);
  if (!ok) return { kind: 'everyday100', text: `<b>${byCash ? 'O dinheiro das contas já está todo comprometido' : `O dia a dia de ${MES[m]} passou do teto`}</b>\n${line} Mande /resumo para ver onde dá para segurar.` };
  if (b.roomCents > 0 && b.everydayCents >= b.roomCents * NEAR) {
    return { kind: 'everyday80', text: `<b>Já foram ${Math.floor((b.everydayCents / b.roomCents) * 100)}% do dinheiro do dia a dia de ${MES[m]}</b>\n${line}` };
  }
  return null;
}

/** Um gasto pra dizer o que foi, com as categorias em botões. `skip` = quantos da lista já passaram. */
export function classifyMessage(d: FinanceData, month: number, year: number, skip = 0): BotMessage | null {
  const list = looseSpending(d, month, year);
  const g = list[skip];
  if (!g) return null;
  const [tx] = g.txs;
  const account = d.accounts.find((a) => a.id === tx.accountId)?.name;
  const [, mm, dd] = tx.date.split('-');
  const options = categoriesFor(d, g.guess).map((c) => ({
    text: c.id === g.guess ? `${c.name} (palpite)` : c.name, callback_data: `cat:${tx.id}:${c.id.slice(0, SHORT_ID)}`,
  }));
  const buttons: InlineButton[][] = [];
  for (let i = 0; i < options.length; i += 2) buttons.push(options.slice(i, i + 2));
  buttons.push([{ text: 'Pular este', callback_data: `catskip:${tx.id}` }]);
  const rest = list.length - skip - 1;
  return {
    text: `<b>O que foi isto?</b>\n${escapeHtml(g.name)}, <b>${formatBRL(g.cents)}</b>\n`
      + `${g.txs.length > 1 ? `${g.txs.length} vezes, a última em ` : ''}${dd}/${mm}${account ? `, ${escapeHtml(account)}` : ''}`
      + (rest > 0 ? `\n<i>${rest === 1 ? 'Falta mais um' : `Faltam mais ${rest}`} depois deste, sem pressa.</i>` : ''),
    buttons,
  };
}

/** O grupo de gastos de que um botão fala. Null = alguém já respondeu. */
export function looseOf(d: FinanceData, txId: string): { group: LooseGroup; index: number; month: number; year: number } | null {
  const tx = d.transactions.find((t) => t.id === txId);
  if (!tx) return null;
  const month = tx.refMonth - 1;
  const list = looseSpending(d, month, tx.refYear);
  const index = list.findIndex((g) => g.txs.some((t) => t.id === txId));
  return index < 0 ? null : { group: list[index], index, month, year: tx.refYear };
}

export function categoryByShortId(d: FinanceData, shortId: string): { id: string; name: string } | null {
  const found = d.categories.filter((c) => c.kind === 'expense' && !c.archived && c.id.startsWith(shortId));
  return shortId.length === SHORT_ID && found.length === 1 ? found[0] : null;
}

export const looseTotalText = (list: LooseGroup[]): string => formatBRL(looseCents(list));
