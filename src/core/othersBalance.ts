// A conta com cada pessoa de fora: o que ela mandou, menos o que saiu do nosso bolso por ela.
import type { OtherPerson, Transaction, UUID } from '@/types';
import { computeInvoiceView } from './invoices';
import { theirPart } from './others';
import type { FinanceData, InvoiceView } from './types';

export interface InvoiceShare {
  /** quanto do total da fatura é de cada pessoa de fora */
  byPerson: Map<UUID, number>;
  /** a soma delas */
  theirCents: number;
  /** o mesmo, já com os fixos que ainda caem no cartão que outra pessoa usa */
  theirProjectedCents: number;
}

/** De quem é cada pedaço de uma fatura. No cartão de outra pessoa, o que ninguém reclamou é dela. */
export function invoiceShare(d: FinanceData, cardId: string, view: InvoiceView): InvoiceShare {
  const user = d.accounts.find((a) => a.id === cardId)?.otherPersonId ?? null;
  const byPerson = new Map<UUID, number>();
  const mine = d.transactions.filter((t) => t.accountId === cardId && (t.otherPersonId || t.otherCents === 0));
  if (!user && mine.length === 0) return { byPerson, theirCents: 0, theirProjectedCents: 0 };

  const marked = new Map(mine.map((t) => [t.id, t]));
  const part = theirPart([]);
  let notUsers = 0;
  for (const r of view.rows) {
    if (r.key.startsWith('proj:')) continue;
    const t = marked.get(r.key.replace(/^parc:/, ''));
    if (!t) continue;
    const sign = r.amountCents < 0 ? -1 : 1;
    const theirs = part(t);
    if (theirs?.personId === user) { notUsers += r.amountCents - sign * theirs!.cents; continue; }
    if (theirs) byPerson.set(theirs.personId, (byPerson.get(theirs.personId) ?? 0) + sign * theirs.cents);
    notUsers += r.amountCents;
  }
  if (user) byPerson.set(user, view.totalCents - notUsers);
  const theirCents = [...byPerson.values()].reduce((s, v) => s + v, 0);
  return { byPerson, theirCents, theirProjectedCents: theirCents + (user ? view.projectedCents - view.postedCents : 0) };
}

export interface OtherEntry {
  key: string;
  kind: 'invoice' | 'tx' | 'opening';
  /** id do cartão, do lançamento ou da pessoa (saldo do começo) */
  id: string;
  dateISO: string;
  /** quando o dinheiro sai (ou saiu) da nossa conta: compra no cartão, só no pagamento da fatura */
  outISO: string;
  /** a favor da pessoa entra positivo; o que saiu por ela, negativo */
  cents: number;
  /** só na fatura */
  view?: InvoiceView;
  tx?: Transaction;
}

export interface OtherBalance {
  person: OtherPerson;
  /** positivo = dinheiro dela guardado com a gente; negativo = ela deve */
  cents: number;
  cardIds: UUID[];
  /** do mais novo pro mais antigo */
  entries: OtherEntry[];
  /** débito e Pix dela de antes do dia combinado: não estão no saldo */
  before: OtherEntry[];
}

/** O saldo com cada pessoa, contando do dia combinado em diante. Fatura entra assim que começa a receber compras. */
export function othersBalances(d: FinanceData): OtherBalance[] {
  const people = (d.otherPeople ?? []).filter((p) => !p.archived);
  if (people.length === 0) return [];
  const part = theirPart(d.accounts);
  const accountOf = new Map(d.accounts.map((a) => [a.id, a]));
  const views = new Map<string, InvoiceView>();
  const marked = new Map(d.transactions.filter((t) => t.otherPersonId).map((t) => [t.id, t]));
  const markedCards = new Set([...marked.values()].map((t) => t.accountId));
  const viewOf = (cardId: string, refMonth: number, refYear: number) => {
    const key = `${cardId}|${refYear}|${refMonth}`;
    const v = views.get(key) ?? computeInvoiceView(d, cardId, refMonth - 1, refYear);
    views.set(key, v);
    return v;
  };

  const outOf = (v: InvoiceView) => (v.status === 'paid' && v.dueISO > d.today ? d.today : v.dueISO);

  return people.map((person) => {
    const theirCards = d.accounts.filter((a) => a.kind === 'card' && a.otherPersonId === person.id);
    const entries: OtherEntry[] = [];
    for (const card of theirCards) {
      for (const inv of d.invoices.filter((i) => i.accountId === card.id)) {
        const view = viewOf(card.id, inv.refMonth, inv.refYear);
        if (view.dueISO < person.since || view.phase === 'upcoming') continue;
        const cents = invoiceShare(d, card.id, view).byPerson.get(person.id) ?? 0;
        if (cents !== 0) entries.push({ key: `fatura:${inv.id}`, kind: 'invoice', id: card.id, dateISO: view.dueISO, outISO: outOf(view), cents: -cents, view });
      }
    }
    // compra dela num cartão que não é o dela: o que vale é a fatura em que cai, não o dia da compra
    for (const card of d.accounts.filter((a) => a.kind === 'card' && a.otherPersonId !== person.id && markedCards.has(a.id))) {
      for (const inv of d.invoices.filter((i) => i.accountId === card.id)) {
        const view = viewOf(card.id, inv.refMonth, inv.refYear);
        if (view.dueISO < person.since || view.phase === 'upcoming') continue;
        for (const r of view.rows) {
          const listed = marked.get(r.key);
          const t = listed ?? marked.get(r.key.replace(/^parc:/, ''));
          const theirs = t && part(t);
          if (!t || theirs?.personId !== person.id || theirs.cents === 0) continue;
          entries.push({
            key: listed ? t.id : `${inv.id}:${r.key}`, kind: 'tx', id: t.id, dateISO: r.dateISO, outISO: outOf(view), cents: r.amountCents < 0 ? theirs.cents : -theirs.cents,
            tx: listed ?? { ...t, date: r.dateISO, installmentNo: r.installmentNo },
          });
        }
      }
    }
    const before: OtherEntry[] = [];
    for (const t of d.transactions) {
      const theirs = part(t);
      const account = accountOf.get(t.accountId);
      // na conta vale quando o dinheiro se moveu
      if (theirs?.personId !== person.id || theirs.cents === 0 || !account || account.kind === 'card' || t.status !== 'cleared' || t.date > d.today) continue;
      (t.date < person.since ? before : entries).push({ key: t.id, kind: 'tx', id: t.id, dateISO: t.date, outISO: t.date, cents: t.kind === 'income' ? theirs.cents : -theirs.cents, tx: t });
    }
    for (const list of [entries, before]) list.sort((a, b) => b.dateISO.localeCompare(a.dateISO));
    // veio antes de tudo
    if (person.openingCents) entries.push({ key: 'comeco', kind: 'opening', id: person.id, dateISO: person.since, outISO: person.since, cents: person.openingCents });
    return { person, cents: entries.reduce((s, e) => s + e.cents, 0), cardIds: theirCards.map((c) => c.id), entries, before };
  });
}

/**
 * Põe no saldo lançamentos de antes do dia combinado. A conta passa a começar no mais antigo
 * deles, e o saldo do começo absorve o que mais entrar junto: só muda o que foi escolhido.
 */
export function countEarlier(d: FinanceData, personId: UUID, keys: string[]): { since: string; openingCents: number } | null {
  const now = othersBalances(d).find((b) => b.person.id === personId);
  const chosen = now?.before.filter((e) => keys.includes(e.key)) ?? [];
  if (!now || chosen.length === 0) return null;
  const since = chosen.reduce((min, e) => (e.dateISO < min ? e.dateISO : min), now.person.since);
  const moved = othersBalances({ ...d, otherPeople: d.otherPeople!.map((p) => (p.id === personId ? { ...p, since } : p)) }).find((b) => b.person.id === personId)!;
  const wanted = now.cents + chosen.reduce((s, e) => s + e.cents, 0);
  return { since, openingCents: now.person.openingCents + wanted - moved.cents };
}

/** Dinheiro que está nas nossas contas mas é de outra pessoa. */
export const heldCents = (d: FinanceData): number => othersBalances(d).reduce((s, b) => s + Math.max(0, b.cents), 0);
