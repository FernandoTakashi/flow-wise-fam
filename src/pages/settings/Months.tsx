import { useState } from 'react';
import { Lock } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { useRun } from '@/hooks/use-run';
import { isoParts, MONTHS_PT } from '@/lib/dates';

const PREVIEW = 4;
const HISTORY = 14;

export function Months() {
  const { isPeriodLocked, role, lockPeriod, unlockPeriod, today } = useFinance();
  const { busy, run } = useRun();
  const [all, setAll] = useState(false);
  const { y, m } = isoParts(today);
  const months = Array.from({ length: all ? HISTORY : PREVIEW }, (_, i) => new Date(y, m - i, 1)).map((d) => ({ month: d.getMonth(), year: d.getFullYear() }));
  return (
    <>
      <PageHeader title="Fechar meses" back="/ajustes" subtitle="Mês fechado não muda mais. Serve para travar o que você já conferiu, e dá para reabrir." />
      {months.map(({ month, year }) => {
        const locked = isPeriodLocked(month, year);
        const name = MONTHS_PT[month];
        return (
          <div key={`${year}-${month}`} className="flex min-h-[62px] items-center justify-between gap-4 border-b border-border">
            <span className="flex items-center gap-2"><span className="font-semibold">{name}</span><span className="text-muted-foreground">{year}</span>{locked && <Lock aria-label="fechado" className="h-4 w-4 text-muted-foreground" />}</span>
            {role === 'owner' && (
              <Button size="sm" variant="secondary" disabled={busy} aria-label={`${locked ? 'Reabrir' : 'Fechar'} ${name} de ${year}`}
                onClick={() => void run(() => (locked ? unlockPeriod(month, year) : lockPeriod(month, year)), `${name} ${locked ? 'reaberto' : 'fechado'}`)}>{locked ? 'Reabrir' : 'Fechar'}</Button>
            )}
          </div>
        );
      })}
      {!all && <Button variant="ghost" className="mt-3 w-full" onClick={() => setAll(true)}>Ver mais meses</Button>}
      {role !== 'owner' && <p className="mt-4 text-[15px] text-muted-foreground">Só quem criou a carteira pode fechar ou reabrir.</p>}
    </>
  );
}
