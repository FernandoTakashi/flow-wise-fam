// A fita de meses: rolar ou tocar escolhe o mês. Verde entrou, coral saiu; só o contorno é o que ainda vai acontecer.
import { useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import type { TimelineMonth } from '@/core';
import { MONTHS_PT, MONTHS_PT_SHORT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const STEP = 54;
const HEIGHT = 150;

export function MonthStrip({ months, index, onPick }: { months: TimelineMonth[]; index: number; onPick: (i: number) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const start = useRef(index);
  const top = useMemo(() => Math.max(1, ...months.flatMap((m) => [m.inCents, m.outCents])), [months]);

  useLayoutEffect(() => { if (strip.current) strip.current.scrollLeft = start.current * STEP; }, []);

  const go = (i: number) => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.current?.scrollTo({ left: i * STEP, behavior: calm ? 'auto' : 'smooth' });
  };
  const onScroll = () => {
    const el = strip.current;
    if (!el) return;
    const i = Math.max(0, Math.min(months.length - 1, Math.round(el.scrollLeft / STEP)));
    if (i !== index) onPick(i);
  };

  return (
    <div ref={strip} onScroll={onScroll} role="group" aria-label="Escolher o mês"
      className="strip no-bar relative -mx-[22px] mt-4 flex overflow-x-auto px-[calc(50%-5px)] lg:mx-0 lg:px-[calc(50%-27px)]">
      {months.map((m, i) => {
        const on = i === index;
        const bar = (cents: number, color: string) => (
          <span className={cn('strip-bar w-[11px] rounded-full',
            m.when === 'future' ? 'border-[1.5px] border-[#D3C9C2]' : 'bg-[#DDD5CF]', on && color)}
          style={{ height: Math.max(11, Math.round((cents / top) * HEIGHT)), '--d': Math.min(20, Math.abs(i - start.current)) } as CSSProperties} />
        );
        return (
          <button key={`${m.year}-${m.month}`} type="button" aria-pressed={on} onClick={() => go(i)}
            aria-label={`${MONTHS_PT[m.month]} de ${m.year}: entrou ${formatBRL(m.inCents)}, saiu ${formatBRL(m.outCents)}`}
            className={cn('w-[54px] shrink-0 snap-center rounded-[20px] pb-2 pt-3 text-center text-[14px] transition-colors duration-300', on ? 'bg-muted font-bold' : 'text-muted-foreground')}>
            <span className="mb-2 flex items-end justify-center gap-1" style={{ height: HEIGHT }}>
              {bar(m.inCents, m.when === 'future' ? 'border-good bg-good/15' : 'bg-good')}
              {bar(m.outCents, m.when === 'future' ? 'border-primary bg-primary/15' : 'bg-primary')}
            </span>
            {MONTHS_PT_SHORT[m.month]}
            <span className="block text-[12.5px] font-medium text-muted-foreground">{m.month === 0 || i === 0 ? m.year : '\u00a0'}</span>
          </button>
        );
      })}
    </div>
  );
}
