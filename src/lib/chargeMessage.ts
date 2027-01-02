// O texto de cobrança pronto pra mandar: o que falta pagar, item por item, e o total.
import { openDebts, txName, type OtherBalance } from '@/core';
import { formatDayMonth, MONTHS_PT } from './dates';
import { formatBRL } from './money';

// no WhatsApp o espaço que não quebra vira um quadradinho em alguns celulares
const money = (cents: number): string => formatBRL(cents).replace(/\u00a0/g, ' ');

export function chargeMessage(b: OtherBalance, today: string): string {
  const debts = openDebts(b);
  const lines = debts.map(({ entry: e, leftCents }) => {
    const parcel = e.tx && (e.tx.installmentOf ?? 0) > 1 ? `, parcela ${e.tx.installmentNo} de ${e.tx.installmentOf}` : '';
    const what = e.view ? `Fatura de ${MONTHS_PT[e.view.refMonth - 1].toLowerCase()} (vence ${formatDayMonth(e.view.dueISO)})`
      : e.tx ? `${txName(e.tx)}${parcel} (${formatDayMonth(e.dateISO)})` : 'Saldo anterior';
    const partly = leftCents < -e.cents ? `falta ${money(leftCents)} de ${money(-e.cents)}` : money(leftCents);
    return `• ${what}: ${partly}`;
  });
  return [
    `Oi, ${b.person.name}! Segue o que está em aberto até hoje, ${formatDayMonth(today)}:`, '',
    ...lines, '',
    `Total: ${money(-b.cents)}`,
    ...(b.entries.some((e) => e.cents > 0) ? ['Já descontei o dinheiro seu que estava comigo.'] : []),
  ].join('\n');
}
