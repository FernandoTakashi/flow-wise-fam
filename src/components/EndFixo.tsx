// A conta fixa acabou: para de aparecer daqui pra frente e os meses passados ficam como estão.
import { useFinance } from '@/contexts/FinanceContext';
import { endOfFixo } from '@/core';
import { MONTHS_PT } from '@/lib/dates';
import type { Recurrence } from '@/types';
import { ConfirmDialog } from './ConfirmDialog';
import { Button } from './ui/button';

export function EndFixo({ rec, from, onDone }: {
  rec: Recurrence;
  /** mês que a pessoa está vendo */
  from?: { month: number; year: number }; onDone: () => void;
}) {
  const { transactions, today, updateRecurrence, unmarkRecurrenceOccurrence } = useFinance();
  const gone = endOfFixo({ transactions, today }, rec.id, from);
  const first = MONTHS_PT[gone.month].toLowerCase();
  const last = MONTHS_PT[(gone.month + 11) % 12];

  const end = async () => {
    // valor já anotado pra um mês que não vai mais ter a conta ficaria solto na previsão
    const notes = transactions.filter((t) => t.recurrenceId === rec.id && t.status === 'pending' && t.source !== 'import'
      && t.occMonth && t.occYear && t.occYear * 12 + t.occMonth - 1 >= gone.year * 12 + gone.month);
    for (const t of notes) await unmarkRecurrenceOccurrence(rec.id, t.occMonth! - 1, t.occYear!);
    await updateRecurrence(rec.id, { endDate: gone.endDate });
    onDone();
  };

  return (
    <ConfirmDialog title={`Encerrar ${rec.description}?`} confirmLabel="Encerrar" destructive={false} onConfirm={end}
      description={`${last} é o último mês. De ${first} em diante, sai da lista e das previsões. O que já passou continua igual, e dá pra voltar atrás em Contas fixas.`}
      trigger={<Button type="button" variant="ghost" className="w-full text-bad">{rec.kind === 'income' ? 'Não recebo mais isto' : 'Não vou ter mais esta conta'}</Button>} />
  );
}
