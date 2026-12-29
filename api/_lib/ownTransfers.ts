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
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000;

/** A descrição traz o nome (todas as palavras) da pessoa? */
function mentions(description: string, name: string | null): boolean {
  const words = new Set(normalizeDesc(description).split(' '));
  const wanted = normalizeDesc(name ?? '').split(' ').filter((w) => w.length >= 3);
  return wanted.length > 0 && wanted.every((w) => words.has(w));
}

/**
 * Ids dos lançamentos que são os dois lados de uma transferência interna: mesmo
 * valor, contas diferentes, até 1 dia de distância e um dos lados citando o
 * dono da outra conta. Só valor e data não bastam: pode ser coincidência.
 */
export function pairOwnTransfers(moves: MoneyMove[]): Set<string> {
  const outs = moves.filter((m) => !m.incoming);
  const ins = moves.filter((m) => m.incoming);
  const pairs = outs.flatMap((o) => ins
    .filter((i) => i.accountId !== o.accountId && i.amountCents === o.amountCents && days(i.date, o.date) <= MAX_DAYS)
    .map((i) => ({
      o, i, dist: days(i.date, o.date),
      score: Number(mentions(o.description, i.ownerName)) + Number(mentions(i.description, o.ownerName)),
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
