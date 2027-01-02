// O que ainda falta uma pessoa de fora pagar, item por item. O dinheiro dela cobre as coisas na
// ordem em que saíram da nossa conta: um Pix feito com o que já estava guardado não é dívida, e a
// compra no cartão só pesa quando a fatura é paga. A lista sempre soma exatamente o que ela deve.
import type { OtherBalance, OtherEntry } from './othersBalance';

export interface OpenDebt {
  entry: OtherEntry;
  /** quanto deste item falta; menor que o valor dele quando uma parte já foi paga */
  leftCents: number;
}

/** compra no cartão sai da conta com a fatura, não no dia dela */
const onCard = (e: OtherEntry): number => (e.view || e.outISO !== e.dateISO ? 1 : 0);

/** Do que saiu primeiro pro que ainda vai sair. Vazio quando a pessoa não deve nada. */
export function openDebts(b: Pick<OtherBalance, 'cents' | 'entries'>): OpenDebt[] {
  if (b.cents >= 0) return [];
  // `entries` vem do mais novo pro mais antigo, com o saldo do começo por último
  const oldestFirst = [...b.entries].reverse().sort((x, y) => x.outISO.localeCompare(y.outISO) || onCard(x) - onCard(y));
  const debts = oldestFirst.filter((e) => e.cents < 0).map((entry) => ({ entry, leftCents: -entry.cents }));
  let paid = 0;
  for (const e of oldestFirst.filter((x) => x.cents > 0)) {
    // compra devolvida abate ela mesma, não a mais antiga
    const bought = e.tx?.refundOf ? debts.find((x) => x.entry.tx?.id === e.tx!.refundOf) : undefined;
    const used = Math.min(bought?.leftCents ?? 0, e.cents);
    if (bought) bought.leftCents -= used;
    paid += e.cents - used;
  }
  for (const x of debts) {
    const used = Math.min(x.leftCents, paid);
    x.leftCents -= used;
    paid -= used;
  }
  return debts.filter((x) => x.leftCents > 0);
}
