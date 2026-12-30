// "Este Pix é o aluguel?": o app desconfia, a pessoa responde com um toque.
import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { isOnce, txName, type FixoQuestion } from '@/core';
import { useAccountTitle } from '@/hooks/use-options';
import { useToast } from '@/hooks/use-toast';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { FixoIcon } from './FixoIcon';
import { Button } from './ui/button';

export function FixoQuestions({ className }: { className?: string }) {
  const { fixoQuestions, linkRecurrenceTx, dismissFixoQuestion } = useFinance();
  const accountTitle = useAccountTitle();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const q = fixoQuestions()[0];
  if (!q) return null;
  const { tx, occ, month } = q;
  const name = occ.recurrence.description;

  const answer = async (fn: () => Promise<void>, title: string) => {
    setBusy(true);
    try { await fn(); toast({ title }); }
    catch (err) { toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  const yes = ({ tx: t, occ: o, month: m, year }: FixoQuestion) => linkRecurrenceTx(o.recurrence.id, m, year, t.id);

  return (
    <section key={tx.id} className={className}>
      <div className="rounded-[22px] bg-muted p-[18px]">
        <div className="flex items-center gap-[13px]">
          <FixoIcon rec={occ.recurrence} className="bg-background" />
          <h2 className="font-sans text-[17px] font-semibold leading-snug tracking-normal">{isOnce(occ.recurrence) ? `Isto é ${name}, que você lançou?` : `Isto é ${name} de ${MONTHS_PT[month].toLowerCase()}?`}</h2>
        </div>
        <p className="mt-3 text-[15px]">
          <span className="block font-semibold">{txName(tx)}</span>
          <span className="text-muted-foreground">{formatBRL(tx.amountCents)}, {formatDayMonthShort(tx.date)}, {accountTitle(tx.accountId)}</span>
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <Button disabled={busy} onClick={() => answer(() => yes(q), `${name} resolvido`)}>É sim</Button>
          <Button variant="secondary" className="bg-background" disabled={busy} onClick={() => answer(() => dismissFixoQuestion(tx.id), 'Certo, fica como gasto comum')}>Não é</Button>
        </div>
      </div>
    </section>
  );
}
