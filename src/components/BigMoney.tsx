import { useEffect, useRef, useState } from 'react';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const DURATION = 550;

/** Número grande que corre do valor anterior até o novo (ao abrir e ao trocar de mês). */
export function BigMoney({ cents, signed, className }: { cents: number; signed?: boolean; className?: string }) {
  const [shown, setShown] = useState(() => Math.round(cents * 0.7));
  const from = useRef(shown);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = cents; setShown(cents); return; }
    const start = performance.now(); const first = from.current;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION);
      from.current = Math.round(first + (cents - first) * (1 - (1 - t) ** 4));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents]);

  const [whole, rest] = formatBRL(Math.abs(shown)).split(',');
  return (
    <div className={cn('whitespace-nowrap font-display text-[clamp(42px,13vw,52px)] font-bold leading-[1.05] tracking-[-0.04em]', className)}>
      <span className="sr-only">{formatBRL(signed ? cents : Math.abs(cents))}</span>
      <span aria-hidden="true">{signed && shown < 0 && '−'}{whole}<span className="text-[.5em] tracking-[-0.02em]">,{rest}</span></span>
    </div>
  );
}
