// Quanto ainda dá para gastar de verdade, sem média nenhuma: o menor entre o que sobra nas
// contas depois de tudo que já se sabe (contas fixas, faturas, parcelas, empréstimos e
// entradas) e o que ainda cabe no orçamento do mês.
import { formatDayMonthShort, isoParts } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { perDayText } from './advice';
import { spendingAccounts } from './balances';
import { computeBudget, type BudgetSummary } from './budget';
import { cashPath } from './cashAhead';
import type { FinanceData } from './types';

export interface Available {
  /** quanto dá para gastar; zero ou negativo = não dá mais */
  cents: number;
  /** quem manda: o dinheiro nas contas ou o teto do dia a dia. Faltando nas contas, são elas */
  by: 'cash' | 'plan';
  /** o que sobra nas contas no ponto mais apertado que já se conhece; null = nenhuma conta conectada */
  cashCents: number | null;
  /** quando é esse ponto mais apertado */
  tightISO: string | null;
  /** faltando nas contas, o dia em que volta a sobrar; null = não se vê isso nos próximos meses */
  backISO: string | null;
  /** o que ainda cabe no orçamento do mês; null = nenhuma entrada conhecida */
  planCents: number | null;
}

/** meses à frente que uma compra de agora pode apertar */
const AHEAD = 3;
/** até onde procurar o dia em que volta a sobrar */
const BACK = 6;
const lastDayISO = (key: number): string => new Date(Date.UTC(Math.floor(key / 12), (key % 12) + 1, 0)).toISOString().slice(0, 10);

/** Mês atual: a partir de hoje. Mês que vem: a partir do fim dele, sem nenhum gasto novo até lá. Null no mês que já passou. */
export function available(d: FinanceData, month: number, year: number, budget?: BudgetSummary): Available | null {
  const { y, m } = isoParts(d.today);
  const now = y * 12 + m; const at = year * 12 + month;
  if (at < now) return null;
  const b = budget ?? computeBudget(d, month, year);
  const planCents = b.incomeCents > 0 ? b.leftCents : null;

  let cashCents: number | null = null; let tightISO: string | null = null; let backISO: string | null = null;
  if (spendingAccounts(d).length > 0) {
    const from = at === now ? d.today : lastDayISO(at);
    // um mês além do que se olha: no fim do horizonte faltam as contas do mês seguinte
    const { startCents, events } = cashPath(d, lastDayISO(at + BACK + 1));
    // o saldo depois de cada conta; no mesmo dia a conta sai antes da entrada, como em cashAhead
    const steps = [{ iso: from, cents: startCents }];
    for (const e of events) {
      const last = steps[steps.length - 1];
      if (e.dateISO < from || (at !== now && e.dateISO === from)) last.cents += e.cents;
      else steps.push({ iso: e.dateISO, cents: last.cents + e.cents });
    }
    const near = steps.filter((s) => s.iso <= lastDayISO(at + AHEAD));
    const tight = near.reduce((a, s) => (s.cents < a.cents ? s : a));
    cashCents = tight.cents; tightISO = tight.iso;
    if (tight.cents <= 0) {
      // de trás pra frente, até o primeiro dia a partir do qual não falta mais
      for (let i = steps.length - 1; i >= 0 && steps[i].cents > 0; i -= 1) if (steps[i].iso <= lastDayISO(at + BACK)) backISO = steps[i].iso;
    }
  }

  const byCash = cashCents !== null && (planCents === null || cashCents <= 0 || cashCents < planCents);
  return { cents: byCash ? cashCents! : planCents ?? 0, by: byCash ? 'cash' : 'plan', cashCents, tightISO, backISO, planCents };
}

/** A mesma resposta em palavras, igual no app e no Telegram. */
export function availableText(a: Available, today: string, future = false): { ok: boolean; title: string; text: string } {
  const ok = a.cents > 0;
  const title = ok ? `Dá para gastar ${future ? 'até' : 'mais'} ${formatBRL(a.cents)}` : future ? 'Ainda não dá para gastar' : 'Não dá para gastar mais';
  const { cashCents: cash, planCents: plan } = a;
  if (ok) {
    return { ok, title, text: a.by === 'cash'
      ? `É o que sobra nas contas depois das contas fixas, faturas e parcelas.${plan !== null ? ` Pelo orçamento caberiam ${formatBRL(plan)}.` : ''}`
      : `É o que ainda cabe no dia a dia do mês${future ? '' : perDayText(a.cents, today)}.${cash !== null ? ` Nas contas sobram ${formatBRL(cash)}.` : ''}` };
  }
  const passed = plan !== null && plan < 0 ? formatBRL(-plan) : null;
  if (a.by === 'plan') {
    return { ok, title, text: `${passed ? `O dia a dia passou ${passed} do que cabia` : 'O dia a dia já usou tudo que cabia'}.${cash !== null ? ` Nas contas ainda sobram ${formatBRL(cash)}, mas gastar agora tira do que é para guardar.` : ''}` };
  }
  const short = a.cents < 0 ? `Faltam ${formatBRL(-a.cents)} para as contas fixas, faturas e parcelas até ${formatDayMonthShort(a.tightISO!)}.` : 'O que há nas contas já está todo comprometido.';
  const back = a.backISO ? `Sem gasto novo, volta a sobrar em ${formatDayMonthShort(a.backISO)}.` : 'Nos próximos meses ainda não volta a sobrar.';
  return { ok, title, text: `${short} ${back}${passed ? ` O dia a dia também passou ${passed} do que cabia.` : ''}` };
}
