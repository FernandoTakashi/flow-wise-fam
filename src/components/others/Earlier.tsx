// Débito e Pix de antes do dia em que a conta com a pessoa começou: ela escolhe os que faltaram.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { txName, type OtherBalance } from '@/core';
import { useRun } from '@/hooks/use-run';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

const signed = (cents: number): string => `${cents > 0 ? '+ ' : '− '}${formatBRL(Math.abs(cents))}`;

export function EarlierPicker({ b, picked: first = [], onDone }: { b: OtherBalance; /** já vem marcado */ picked?: string[]; onDone?: () => void }) {
  const { countEarlier } = useFinance();
  const { busy, run } = useRun();
  const [picked, setPicked] = useState<string[]>(first);
  const chosen = b.before.filter((e) => picked.includes(e.key));
  const sum = chosen.reduce((s, e) => s + e.cents, 0);
  const toggle = (key: string) => setPicked((l) => (l.includes(key) ? l.filter((k) => k !== key) : [...l, key]));
  const save = async () => {
    if (await run(() => countEarlier(b.person.id, chosen.map((e) => e.key)), 'Agora conta no saldo')) { setPicked([]); onDone?.(); }
  };
  return (
    <div>
      <p className="text-[15px] text-muted-foreground">
        A conta com {b.person.name} começou em {formatDayMonthShort(b.person.since)}, por isso estes ficaram fora do saldo. Marque todos os que faltaram, de uma vez. Os que você não marcar são tratados como já acertados.
      </p>
      <ul className="mt-2">
        {b.before.map((e) => {
          const on = picked.includes(e.key);
          return (
            <li key={e.key}>
              <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(e.key)}
                className="flex min-h-[62px] w-full items-center gap-[13px] border-b border-border py-2.5 text-left active:bg-muted/70">
                <span aria-hidden="true" className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px]', on ? 'bg-ink text-white' : 'border-2 border-border')}>
                  {on && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{txName(e.tx!)}</span>
                  <span className="block text-[14px] text-muted-foreground">{formatDayMonthShort(e.dateISO)}</span>
                </span>
                <span className={cn('shrink-0 font-semibold', e.cents > 0 && 'text-good')}>{signed(e.cents)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {chosen.length > 0 && (
        <Button className="mt-4 w-full" disabled={busy} onClick={save}>
          {busy ? 'Salvando…' : sum === 0 ? 'Contar no saldo' : `Contar ${formatBRL(Math.abs(sum))} no saldo`}
        </Button>
      )}
    </div>
  );
}
