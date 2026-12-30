// Open Finance — reconhece sozinho qual lançamento do banco é cada fixo.
// Pura: recebe as ocorrências em aberto e os lançamentos livres, devolve os pares.
//
// Sinais, do mais forte pro mais fraco:
//   1) regra aprendida (recurrences.match_text) — vale mesmo se o valor variar;
//   2) valor idêntico e nome do fixo na descrição;
//   3) valor idêntico "quebrado" (12,34; 1.234,56) — coincidência improvável;
//   4) nome do fixo na descrição e valor parecido.
// Gasto lançado antes do banco (`once`): a pessoa disse o valor, a conta e o dia, então o valor
// idêntico basta, e compra parcelada vale pela primeira parcela.
// Valor redondo sem o nome não basta: R$ 100 pode ser qualquer PIX.
import { normalizeDesc } from './text.js';

export interface OpenOccurrence {
  recurrenceId: string; kind: string; description: string; amountCents: number;
  accountId: string | null; matchText: string | null; installments: boolean;
  /** acontece uma vez só: a pessoa lançou antes de o banco registrar */
  once?: boolean;
  dueISO: string; month: number; year: number;
}
export interface FreeTx {
  id: string; accountId: string; kind: string; date: string; description: string; amountCents: number;
  installmentOf: number | null; installmentNo?: number | null;
}
export interface RecurrencePair { occurrence: OpenOccurrence; tx: FreeTx; exact: boolean }

const WINDOW_DAYS = 12;
const MAX_GAP = 0.5;
/** sem o nome, o valor igual só vale perto do dia dito: o banco registra no dia ou logo depois */
const ONCE_BEFORE = 2;
const ONCE_AFTER = 7;

// palavras que aparecem em muitos fixos/lançamentos e não identificam nenhum
const COMMON = new Set(('CONTA PLANO SAUDE CARRO CASA PREDIO VIDA TAXA MENSAL MENSALIDADE PAGAMENTO PARCELA BOLETO BANCO CARTAO '
  + 'CREDITO DEBITO AUTOMATICO PIX ENVIADO ENVIADA RECEBIDO RECEBIDA TRANSFERENCIA PELO PELA COM DOS DAS TOTAL SAO PAULO').split(' '));
const ALIASES: Record<string, string[]> = {
  LUZ: ['ELETROPAULO', 'ENEL', 'CEMIG', 'COPEL', 'CPFL', 'ENERGISA', 'ENERGIA', 'NEOENERGIA', 'ELEKTRO'],
  ENERGIA: ['ELETROPAULO', 'ENEL', 'CEMIG', 'COPEL', 'CPFL', 'ENERGISA', 'NEOENERGIA', 'ELEKTRO'],
  AGUA: ['SABESP', 'COPASA', 'SANEPAR', 'CEDAE', 'CORSAN'],
};

const nameWords = (description: string): string[] =>
  normalizeDesc(description).split(' ')
    .flatMap((w) => [...(w.length >= 3 && !COMMON.has(w) ? [w] : []), ...(ALIASES[w] ?? [])]);

const between = (from: string, to: string) => (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000;
const days = (a: string, b: string) => Math.abs(between(a, b));

/** Quanto o lançamento difere do esperado. Compra parcelada pode ter sido dita pelo total ou pela parcela. */
function gapOf(o: OpenOccurrence, t: FreeTx): number {
  const gap = Math.abs(t.amountCents - o.amountCents);
  const of = t.installmentOf ?? 0;
  if (!o.once || of < 2) return gap;
  const whole = Math.abs(t.amountCents * of - o.amountCents);
  // a divisão em parcelas perde centavos
  return Math.min(gap, whole < of ? 0 : whole);
}

function score(o: OpenOccurrence, t: FreeTx): number {
  if (t.kind !== o.kind || days(t.date, o.dueISO) > WINDOW_DAYS) return 0;
  // compra parcelada não é mensalidade
  if ((t.installmentOf ?? 0) > 1 && !o.installments && !(o.once && t.installmentNo === 1)) return 0;
  const gap = gapOf(o, t) / o.amountCents;
  if (gap > MAX_GAP) return 0;                       // ex.: o IOF da assinatura traz o mesmo nome
  const desc = normalizeDesc(t.description);
  const words = desc.split(' ');
  if (o.matchText && desc.includes(o.matchText)) return 4;
  const named = nameWords(o.description).some((w) => words.some((d) => d === w || (w.length >= 6 && d.startsWith(w)))); // plural/emenda
  if (gap === 0 && named) return 3;
  if (o.once && gap === 0) {
    const late = between(o.dueISO, t.date);
    return o.accountId === t.accountId && late >= -ONCE_BEFORE && late <= ONCE_AFTER ? 2 : 0;
  }
  if (gap === 0 && o.amountCents % 500 !== 0) return 2;
  return named ? 1 : 0;
}

/** Cada lançamento serve a um fixo e vice-versa; os pares mais certos são formados primeiro. */
export function matchRecurrences(occurrences: OpenOccurrence[], txs: FreeTx[]): RecurrencePair[] {
  const all = occurrences.flatMap((o, i) => txs.map((t) => ({
    o, t, i, s: score(o, t), gap: gapOf(o, t),
    other: o.accountId && o.accountId !== t.accountId ? 1 : 0, dist: days(t.date, o.dueISO),
  }))).filter((c) => c.s > 0)
    .sort((a, b) => b.s - a.s || a.other - b.other || a.gap - b.gap || a.dist - b.dist);
  const usedOcc = new Set<number>();
  const usedTx = new Set<string>();
  const out: RecurrencePair[] = [];
  for (const c of all) {
    if (usedOcc.has(c.i) || usedTx.has(c.t.id)) continue;
    usedOcc.add(c.i); usedTx.add(c.t.id);
    out.push({ occurrence: c.o, tx: c.t, exact: c.gap === 0 });
  }
  return out;
}
