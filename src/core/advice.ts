// O que vale a pena fazer agora, tirado dos números do mês. São as mesmas frases no app e no
// Telegram. Só fala do mês atual: do que já passou não há o que decidir.
import { formatDayMonthShort, isoParts, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { available } from './available';
import { computeBudget, fixedFilter, type BudgetRow, type BudgetSummary } from './budget';
import { ownOfEntry } from './others';
import { topPlaces } from './places';
import { isOnce } from './recurrences';
import { netOfRefunds } from './refunds';
import { spendTx } from './spending';
import type { FinanceData, UUID } from './types';

export type AdviceKind = 'next' | 'bills' | 'pace' | 'category' | 'place' | 'subscriptions' | 'raise' | 'save' | 'saved';

export interface Advice {
  key: string;
  kind: AdviceKind;
  title: string;
  text: string;
  /** categoria de que se fala, quando é de uma */
  category?: { id: UUID; name: string };
  /** lugar de que se fala: abre o extrato já filtrado */
  place?: string;
}

/** depois deste dia, o que interessa já é o mês que vem */
const NEXT_FROM_DAY = 20;
/** antes disso ainda não dá pra falar em ritmo */
const PACE_FROM_DAY = 6;
const MAX_CATEGORIES = 2;
/** compra pequena e repetida: o que se corta sem sentir */
const SMALL_CENTS = 8000;
const SMALL_COUNT = 4;
const SMALL_TOTAL_CENTS = 12000;
const MIN_SUBSCRIPTIONS = 3;
const RAISE_SHARE = 0.1;
const RAISE_CENTS = 1500;

const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const list = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0] ?? '');
const times = (n: number): string => `${n} ${n === 1 ? 'compra' : 'compras'}`;

/** ", ou R$ 62,00 por dia até o dia 31" — vazio no último dia e quando não sobra nada. */
export function perDayText(leftCents: number, today: string): string {
  const { y, m, d } = isoParts(today);
  const last = new Date(y, m + 1, 0).getDate();
  return leftCents > 0 && d < last ? `, ou ${formatBRL(Math.floor(leftCents / (last - d + 1)))} por dia até o dia ${last}` : '';
}

export function advice(d: FinanceData, budget?: BudgetSummary): Advice[] {
  const { y, m, d: day } = isoParts(d.today);
  const b = budget ?? computeBudget(d, m, y);
  const mes = MONTHS_PT[m].toLowerCase();
  const isFixed = fixedFilter(d);
  const spent = spendTx(d.transactions, d.accounts).filter((t) => t.refMonth === m + 1 && t.refYear === y);
  const everyday = spent.filter((t) => !isFixed(t));
  const out: Advice[] = [];
  const can = available(d, m, y, b);
  const canCents = can?.cents ?? 0;
  // não dá para gastar mais: falta dinheiro nas contas ou o dia a dia passou do teto
  const over = !!can && (can.cashCents !== null || can.planCents !== null) && canCents <= 0;

  // --- o mês que vem já tem dono? ---
  if (over || day >= NEXT_FROM_DAY) {
    const at = new Date(y, m + 1, 1);
    const n = computeBudget(d, at.getMonth(), at.getFullYear());
    const a = available(d, at.getMonth(), at.getFullYear(), n);
    const name = MONTHS_PT[at.getMonth()];
    if (a && a.by === 'cash' && a.cents <= 0) {
      out.push({
        key: 'next', kind: 'next', title: `Em ${name.toLowerCase()} ainda não dá para gastar`,
        text: `Só com o que já se sabe, faltam ${formatBRL(-a.cents)} nas contas em ${formatDayMonthShort(a.tightISO!)}. Compra parcelada agora aumenta isso.`,
      });
    } else if (a && a.by === 'cash') {
      out.push({
        key: 'next', kind: 'next', title: `Em ${name.toLowerCase()} dá para gastar até ${formatBRL(a.cents)}`,
        text: 'É o que sobra nas contas depois das contas fixas, faturas e parcelas que já se conhecem.',
      });
    } else if (n.incomeCents > 0 && n.everydayCents > 0) {
      out.push({
        key: 'next', kind: 'next',
        title: n.leftCents >= 0 ? `Em ${name.toLowerCase()} cabem só mais ${formatBRL(n.leftCents)}` : `${name} já passou ${formatBRL(-n.leftCents)} do teto`,
        text: `${formatBRL(n.everydayCents)} em parcelas e compras já caem ${n.leftCents >= 0 ? `lá, de ${formatBRL(n.roomCents)} para o dia a dia` : 'lá. Segure compras parceladas até as atuais acabarem'}.`,
      });
    }
  }

  // --- contas fixas acima da metade das entradas fixas ---
  if (b.incomeCents > 0 && b.billsCents > b.fixedCapCents) {
    // empréstimo quitado pesou neste mês, mas não há mais o que renegociar
    const paidOff = d.recurrences.filter((r) => r.active && r.kind === 'expense' && r.installmentsTotal
      && (r.installmentsDone ?? 0) + d.transactions.filter((t) => t.recurrenceId === r.id && t.status === 'cleared').length >= r.installmentsTotal);
    const paidIds = new Set(paidOff.map((r) => r.id));
    const paidTx = spent.filter((t) => isFixed(t) && t.recurrenceId && paidIds.has(t.recurrenceId));
    const paidCents = paidTx.reduce((s, t) => s + t.amountCents, 0);
    const paidNames = paidOff.filter((r) => paidTx.some((t) => t.recurrenceId === r.id)).map((r) => r.description);
    const onlyLoan = paidCents > 0 && b.billsCents - paidCents <= b.fixedCapCents;
    const big = d.recurrences.filter((r) => !paidIds.has(r.id) && r.active && r.kind === 'expense' && !isOnce(r) && r.startDate <= d.today && (!r.endDate || r.endDate >= d.today))
      .sort((a, c) => c.amountCents - a.amountCents).slice(0, 2).map((r) => r.description);
    out.push({
      key: 'bills', kind: 'bills', title: `Contas fixas ${formatBRL(b.billsCents - b.fixedCapCents)} acima da metade das entradas fixas`,
      text: onlyLoan ? `Foi por causa de ${list(paidNames)}: ${formatBRL(paidCents)} para quitar. Sem isso, elas cabem na metade.`
        : big.length > 0 ? `As que mais pesam: ${list(big)}. Veja se dá para renegociar ou encerrar alguma.` : 'Veja se dá para renegociar ou encerrar alguma.',
    });
  }

  // --- neste ritmo o dinheiro acaba antes do mês ---
  const lastDay = new Date(y, m + 1, 0).getDate();
  if (canCents > 0 && day >= PACE_FROM_DAY && day < lastDay) {
    // parcela de compra antiga cai de uma vez: não é ritmo
    const parcels = everyday.filter((t) => (t.installmentNo ?? 1) > 1).reduce((s, t) => s + t.amountCents, 0) + b.undetailedCents + b.aheadCents;
    const perDay = Math.max(0, b.everydayCents - parcels) / day;
    const lasts = day + Math.floor(canCents / Math.max(1, perDay));
    if (lasts < lastDay) {
      out.push({
        key: 'pace', kind: 'pace', title: `Nesse ritmo, o dinheiro do dia a dia acaba dia ${lasts}`,
        text: `Estão saindo ${formatBRL(Math.round(perDay))} por dia. Para chegar ao fim de ${mes}, o ideal é até ${formatBRL(Math.floor(canCents / (lastDay - day + 1)))}.`,
      });
    }
  }

  // --- onde dá para segurar: o que passou do limite e, sem dinheiro para gastar, as maiores ---
  // assinaturas têm a dica delas
  const free = (r: BudgetRow) => r.spentCents - r.fixedCents;
  const loud = b.rows.filter((r) => r.categoryId && (r.overCents > 0 || (over && r.limitCents == null))
    && !/^outros$|assinatura/.test(plain(r.name).trim()) && free(r) > 0)
    .sort((a, c) => c.overCents - a.overCents || free(c) - free(a)).slice(0, MAX_CATEGORIES);
  for (const r of loud) {
    const top = topPlaces(netOfRefunds(everyday.filter((t) => t.categoryId === r.categoryId)))[0];
    out.push({
      key: `category:${r.categoryId}`, kind: 'category', category: { id: r.categoryId!, name: r.name },
      title: r.overCents > 0 ? `${r.name}: ${formatBRL(r.overCents)} acima do limite` : `${r.name} levou ${formatBRL(free(r))} do dia a dia`,
      text: [r.limitCents != null && `O limite é ${formatBRL(r.limitCents)}.`, top ? `O que mais pesou foi ${top.name}, ${formatBRL(top.cents)}${top.count > 1 ? ` em ${times(top.count)}` : ''}.` : r.limitCents == null && 'Está entre os maiores gastos do mês.'].filter(Boolean).join(' '),
    });
  }

  // --- compras pequenas que viram uma grande ---
  const small = topPlaces(netOfRefunds(everyday)).find((p) => p.count >= SMALL_COUNT && p.cents >= SMALL_TOTAL_CENTS && p.cents / p.count <= SMALL_CENTS);
  if (small) {
    out.push({
      key: `place:${small.key}`, kind: 'place', place: small.name, title: `${small.name}: ${times(small.count)}, ${formatBRL(small.cents)}`,
      text: `Dá ${formatBRL(Math.round(small.cents / small.count))} cada vez. Metade disso deixaria ${formatBRL(Math.round(small.cents / 2))} por mês no bolso.`,
    });
  }

  // --- assinaturas somadas ---
  const subs = d.categories.find((c) => c.kind === 'expense' && /assinatura/.test(plain(c.name)));
  const services = subs ? topPlaces(netOfRefunds(spent.filter((t) => t.categoryId === subs.id))) : [];
  if (subs && services.length >= MIN_SUBSCRIPTIONS) {
    const sum = services.reduce((s, p) => s + p.cents, 0);
    out.push({
      key: 'subscriptions', kind: 'subscriptions', category: { id: subs.id, name: subs.name }, title: `${services.length} assinaturas, ${formatBRL(sum)} no mês`,
      text: `São ${formatBRL(sum * 12)} por ano. As maiores: ${list(services.slice(0, 3).map((p) => p.name))}. Tem alguma que ninguém usa?`,
    });
  }

  // --- conta fixa que subiu ---
  const raises = d.recurrences.filter((r) => r.active && r.kind === 'expense' && !r.installmentsTotal).flatMap((r) => {
    const paid = d.transactions.filter((t) => t.recurrenceId === r.id && t.source === 'import' && t.amountCents > 0 && t.date <= d.today)
      .map((t) => ({ ...t, amountCents: ownOfEntry(t) })).filter((t) => t.amountCents > 0)
      .sort((a, c) => c.date.localeCompare(a.date));
    const [last, ...rest] = paid;
    const before = rest.slice(0, 3);
    if (!last || before.length < 2 || last.refYear * 12 + last.refMonth < y * 12 + m) return [];
    const usual = Math.round(before.reduce((s, t) => s + t.amountCents, 0) / before.length);
    const up = last.amountCents - usual;
    return up >= RAISE_CENTS && up >= usual * RAISE_SHARE ? [{ r, up, usual, last: last.amountCents }] : [];
  }).sort((a, c) => c.up - a.up);
  if (raises[0]) {
    const { r, up, usual, last } = raises[0];
    out.push({
      key: `raise:${r.id}`, kind: 'raise', title: `${r.description} subiu ${formatBRL(up)}`,
      text: `Veio ${formatBRL(last)}, e a média era ${formatBRL(usual)}. Vale conferir a conta ou pedir desconto.`,
    });
  }

  // --- guardar ---
  // resgate não aumenta a meta
  const missing = b.saveTargetCents - Math.max(0, b.investedThisMonthCents);
  if (b.incomeCents > 0 && b.saveTargetCents > 0) {
    if (missing <= 0) {
      out.push({ key: 'saved', kind: 'saved', title: `A meta de guardar de ${mes} está cumprida`, text: `Foram ${formatBRL(b.investedThisMonthCents)} para os investimentos.` });
    } else if (!over) {
      out.push({
        key: 'save', kind: 'save', title: `Faltam ${formatBRL(missing)} para guardar o combinado`,
        text: 'Separar logo que o salário cai funciona melhor do que esperar sobrar.',
      });
    }
  }
  return out;
}
