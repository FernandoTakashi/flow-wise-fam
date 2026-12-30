// Quanto do dinheiro de hoje ainda é livre, descontando tudo que sai antes da próxima entrada.
import { useMemo, useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const amount = (cents: number) => `${cents < 0 ? '−' : '+'} ${formatBRL(Math.abs(cents)).replace(/^R\$\s*/, '')}`;

export function FreeMoney() {
  const { cashAhead } = useFinance();
  const [open, setOpen] = useState(false);
  const { freeCents, startCents, events, next } = useMemo(() => cashAhead(), [cashAhead]);
  if (events.length === 0 && !next) return null;

  const short = freeCents < 0;
  const until = next ? ` até ${formatDayMonthShort(next.dateISO)}` : '';
  return (
    <section>
      <h2 className="font-sans text-[15px] font-semibold tracking-normal">{short ? `Falta${until}` : `Livre${until}`}</h2>
      <div className={cn('font-display text-[42px] font-bold leading-[1.1] tracking-[-0.03em] tabular-nums', short && 'text-[#B3321C]')}>
        {formatBRL(Math.abs(freeCents))}
      </div>
      <p className="mt-1 max-w-[52ch] text-[14px] text-muted-foreground">
        {short
          ? 'O saldo de hoje não cobre tudo que sai antes da próxima entrada.'
          : 'Dá para gastar isso sem faltar para nenhuma conta.'}
        {next && ` Dia ${formatDayMonthShort(next.dateISO)} entra ${next.label}, ${formatBRL(next.cents)}.`}
      </p>
      {events.length > 0 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
          className="mt-3 h-10 rounded-xl bg-[#EFE6DF] px-3.5 text-[14px] font-bold transition-transform active:scale-[.97]">
          {open ? 'Esconder a conta' : 'Ver a conta'}
        </button>
      )}
      {open && (
        <ul className="mt-2 text-[15px] duration-300 animate-in fade-in-0 slide-in-from-top-1 motion-reduce:animate-none">
          <li className="flex justify-between gap-3 border-b border-border py-2.5"><span>Nas contas hoje</span><strong className="tabular-nums">{formatBRL(startCents)}</strong></li>
          {events.map((e) => (
            <li key={e.key} className="flex justify-between gap-3 border-b border-border py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{e.label}</span>
                <span className={cn('block text-[14px]', e.late ? 'text-[#B3321C]' : 'text-muted-foreground')}>
                  {e.late ? (e.cents > 0 ? 'era pra entrar' : 'venceu') : e.cents > 0 ? 'entra' : 'vence'} {formatDayMonthShort(e.dateISO)}
                </span>
              </span>
              <strong className={cn('shrink-0 tabular-nums', e.cents > 0 && 'text-[#17704A]')}>{amount(e.cents)}</strong>
            </li>
          ))}
          <li className="flex justify-between gap-3 py-2.5 font-bold"><span>{short ? 'Falta' : 'Livre'}</span><span className="tabular-nums">{formatBRL(Math.abs(freeCents))}</span></li>
        </ul>
      )}
    </section>
  );
}
