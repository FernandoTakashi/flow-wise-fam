// Open Finance — dinheiro que só muda de conta dentro da carteira (salário que
// vai pro banco do dia a dia, PIX entre o casal). A Pluggy só marca como "conta
// própria" quando reconhece o titular, e nunca entre duas pessoas; aqui os dois
// lados estão importados, então dá pra casar a saída com a entrada.
import { normalizeDesc } from './text.js';

export interface MoneyMove {
  id: string; accountId: string; date: string; amountCents: number; description: string;
  /** entrou na conta (true) ou saiu (false) */
  incoming: boolean;
  /** nome de quem é a conta */
  ownerName: string | null;
}

const MAX_DAYS = 1;
/** PIX feito no sábado: alguns bancos só lançam a entrada no próximo dia útil (feriado emendado = 4 dias) */
const LATE_ENTRY_DAYS = 4;
const daysAfter = (a: string, b: string) => (Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;
const days = (a: string, b: string) => Math.abs(daysAfter(a, b));

/** A descrição traz o nome (todas as palavras) da pessoa? */
function mentions(description: string, name: string | null): boolean {
  const words = new Set(normalizeDesc(description).split(' '));
  const wanted = normalizeDesc(name ?? '').split(' ').filter((w) => w.length >= 3);
  return wanted.length > 0 && wanted.every((w) => words.has(w));
}

// "Transferência enviada pelo Pix", sem dizer pra quem
const GENERIC = new Set('PIX TRANSFERENCIA TRANSF ENVIADO ENVIADA RECEBIDO RECEBIDA PELO PELA DE DO DA ENTRE CONTAS TED DOC'.split(' '));
const nameless = (description: string): boolean => normalizeDesc(description).split(' ').every((w) => !w || GENERIC.has(w));

const CREDIT_PIX = /valor adicionado.*cart[aã]o de cr[eé]dito/i;
const RETURNED = /^estorno\b/i;
const RETURN_DAYS = 5;

/**
 * Dinheiro que entra e sai da mesma conta sem ser renda nem gasto: PIX que voltou
 * (estorno) e PIX no crédito. No Nubank, o PIX no crédito passa pela conta: entra
 * "valor adicionado por cartão de crédito" e sai o PIX, no mesmo valor. O gasto de
 * verdade é o do cartão (que já traz quem recebeu e a taxa).
 */
export function pairPassThrough(moves: MoneyMove[]): Set<string> {
  const used = new Set<string>();
  for (const i of moves.filter((m) => m.incoming && (CREDIT_PIX.test(m.description) || RETURNED.test(m.description)))) {
    const reach = RETURNED.test(i.description) ? RETURN_DAYS : MAX_DAYS;
    const o = moves.filter((m) => !m.incoming && !used.has(m.id) && m.accountId === i.accountId
      && m.amountCents === i.amountCents && days(m.date, i.date) <= reach)
      .sort((a, b) => days(a.date, i.date) - days(b.date, i.date))[0];
    if (o) { used.add(i.id); used.add(o.id); }
  }
  return used;
}

/**
 * Ids dos lançamentos que são os dois lados de uma transferência interna: mesmo
 * valor, contas diferentes, datas próximas e um dos lados citando o dono
 * da outra conta (ou os dois sem dizer nome nenhum). Só valor e data não bastam: pode ser
 * coincidência.
 */
export function pairOwnTransfers(moves: MoneyMove[]): Set<string> {
  const outs = moves.filter((m) => !m.incoming);
  const ins = moves.filter((m) => m.incoming);
  const pairs = outs.flatMap((o) => ins
    .filter((i) => i.accountId !== o.accountId && i.amountCents === o.amountCents
      && daysAfter(i.date, o.date) >= -MAX_DAYS && daysAfter(i.date, o.date) <= LATE_ENTRY_DAYS)
    .map((i) => ({
      o, i, dist: days(i.date, o.date),
      score: Number(mentions(o.description, i.ownerName)) + Number(mentions(i.description, o.ownerName))
        + (nameless(o.description) && nameless(i.description) && days(i.date, o.date) <= MAX_DAYS ? 0.5 : 0),
    })))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || a.dist - b.dist);
  const used = new Set<string>();
  for (const { o, i } of pairs) {
    if (used.has(o.id) || used.has(i.id)) continue;
    used.add(o.id); used.add(i.id);
  }
  return used;
}
