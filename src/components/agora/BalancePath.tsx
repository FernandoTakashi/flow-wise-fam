// O saldo de hoje até a próxima entrada. Arrastar o dedo (ou as setas) mostra cada dia no número grande.
import { useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { balanceCurve, type BalancePoint } from '@/lib/balanceCurve';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const TOP = 16;
const BOTTOM = 160;
const EDGE = 9;

const dayOf = (p: BalancePoint) => (p.dateISO ? formatDayMonthShort(p.dateISO) : 'agora');

export function BalancePath({ points, picked, onPick }: {
  points: BalancePoint[]; picked: number | null; onPick: (i: number | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const id = useId();

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const last = points.length - 1;
  const tight = points.findIndex((p) => p.kind === 'tight');
  const shape = useMemo(() => {
    const values = points.map((p) => p.cents);
    const max = Math.max(0, ...values); const min = Math.min(0, ...values);
    // raiz da distância em dias: semana parada encolhe, contas em dias seguidos ganham espaço pra curva respirar
    const steps: number[] = [0];
    for (let i = 1; i < points.length; i += 1) steps.push(steps[i - 1] + Math.sqrt(points[i].at - points[i - 1].at));
    const span = steps[last] || 1;
    const y = (cents: number) => TOP + ((max - cents) / (max - min || 1)) * (BOTTOM - TOP);
    const xy = points.map((p, i) => ({ x: EDGE + (steps[i] / span) * Math.max(0, width - EDGE * 2), y: y(p.cents) }));
    const line = balanceCurve(xy, width * 0.2);
    return { xy, line, zero: y(0), area: `${line}V${y(0)}H${xy[0].x}Z`, below: min < 0 };
  }, [points, last, width]);

  if (points.length < 2) return null;

  const { xy, line, area, zero, below } = shape;
  // no vermelho, o aviso do ponto mais apertado fica entre a curva e as datas
  const height = BOTTOM + (below ? 60 : 36);
  const focus = picked ?? tight;
  const spot = xy[focus];
  const spotColor = points[focus].cents < 0 ? 'bg-primary' : 'bg-good';

  const pickNear = (e: PointerEvent) => {
    const x = e.clientX - (box.current?.getBoundingClientRect().left ?? 0);
    let best = 0;
    xy.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(xy[best].x - x)) best = i; });
    if (best !== picked) onPick(best);
  };
  const onKey = (e: KeyboardEvent) => {
    const to = { ArrowRight: focus + 1, ArrowLeft: focus - 1, Home: 0, End: last }[e.key];
    if (e.key === 'Escape') onPick(null);
    if (to === undefined) return;
    e.preventDefault();
    onPick(Math.max(0, Math.min(last, to)));
  };
  // o rótulo acompanha o ponto sem sair da tela
  const hold = (x: number, half: number) => Math.max(half, Math.min(width - half, x));

  return (
    <div ref={box} role="slider" tabIndex={0} aria-label="Saldo dia a dia até a próxima entrada"
      aria-valuemin={0} aria-valuemax={last} aria-valuenow={focus} aria-valuetext={`${dayOf(points[focus])}: ${formatBRL(points[focus].cents)}`}
      onPointerDown={pickNear} onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) pickNear(e); }}
      onPointerUp={(e) => { if (e.pointerType !== 'mouse') onPick(null); }} onPointerLeave={() => onPick(null)} onPointerCancel={() => onPick(null)}
      onKeyDown={onKey} onBlur={() => onPick(null)}
      className="relative mt-4 cursor-crosshair touch-pan-y select-none rounded-xl text-[13px] font-medium text-muted-foreground"
      style={{ height }}>
      {width > 0 && (
        <>
          <svg width={width} height={height} className="path-area absolute inset-0" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}u`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={TOP} y2={zero}>
                <stop offset="0" stopColor="hsl(var(--good))" stopOpacity=".24" /><stop offset="1" stopColor="hsl(var(--good))" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={zero} y2={BOTTOM}>
                <stop offset="0" stopColor="hsl(var(--primary))" stopOpacity="0" /><stop offset="1" stopColor="hsl(var(--primary))" stopOpacity=".3" />
              </linearGradient>
              <clipPath id={`${id}a`}><rect x="0" y="0" width={width} height={zero} /></clipPath>
              <clipPath id={`${id}b`}><rect x="0" y={zero} width={width} height={height} /></clipPath>
            </defs>
            <path d={area} fill={`url(#${id}u)`} clipPath={`url(#${id}a)`} />
            {below && <path d={area} fill={`url(#${id}d)`} clipPath={`url(#${id}b)`} />}
          </svg>
          <svg width={width} height={height} className="absolute inset-0 overflow-visible" aria-hidden="true">
            <defs>
              <linearGradient id={`${id}l`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={zero - 12} y2={zero + 12}>
                <stop offset="0" stopColor="hsl(var(--good))" /><stop offset="1" stopColor={below ? 'hsl(var(--primary))' : 'hsl(var(--good))'} />
              </linearGradient>
            </defs>
            <line x1="0" x2={width} y1={zero} y2={zero} stroke="hsl(var(--input))" strokeWidth="1" />
            <path d={line} className="path-line" fill="none" stroke={`url(#${id}l)`} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {/* o que ainda vem depois do dia escolhido fica apagado */}
          {picked !== null && <span className="absolute right-0 top-0 bg-background/70" style={{ left: spot.x, height: BOTTOM + 14 }} />}
          {picked !== null && <span className="absolute w-px bg-foreground/25" style={{ left: spot.x, top: 0, height: BOTTOM + 14 }} />}
          {points[last].kind === 'in' && focus !== last && (
            <span className="path-dot absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-good ring-[3px] ring-background" style={{ left: xy[last].x, top: xy[last].y }} />
          )}
          <span className="path-spot absolute left-0 top-0" style={{ transform: `translate(${spot.x}px, ${spot.y}px)` }}>
            <span className={cn('path-halo absolute -left-[15px] -top-[15px] h-[30px] w-[30px] rounded-full opacity-20', spotColor)} />
            <span className={cn('path-dot absolute h-[15px] w-[15px] -translate-x-1/2 -translate-y-1/2 rounded-full ring-[3px] ring-background', spotColor)} />
          </span>
          {picked === null && tight > 0 && (
            <span className="path-note absolute -translate-x-1/2 whitespace-nowrap text-foreground" style={{ left: hold(spot.x, 50), top: spot.y + 18 }}>mais apertado</span>
          )}
          {picked === null ? (
            <>
              <span className="absolute bottom-0 left-0">agora</span>
              <span className="absolute bottom-0 right-0">{dayOf(points[last])}</span>
            </>
          ) : (
            <span className="absolute bottom-0 -translate-x-1/2 whitespace-nowrap font-semibold text-foreground" style={{ left: hold(spot.x, 22) }}>{dayOf(points[focus])}</span>
          )}
        </>
      )}
    </div>
  );
}
