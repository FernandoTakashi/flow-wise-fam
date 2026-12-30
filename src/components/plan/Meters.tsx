// Os três tetos: contas fixas até 50% das entradas fixas; do que entrou, dia a dia até 30% e 20% para guardar.
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { EVERYDAY_SHARE, FIXED_SHARE, type BudgetSummary } from '@/core';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

interface Meter { label: string; cents: number; capCents: number; cap: string; /** 50% de quê */ of: string; over: boolean; share: number }

const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function metersOf(b: BudgetSummary): { bills: Meter; everyday: Meter; save: Meter } {
  const saved = Math.max(0, b.investedThisMonthCents);
  const of = 'do que entrou';
  const share = (cents: number) => pct(cents, b.incomeCents);
  return {
    bills: { label: 'Contas fixas', cents: b.billsCents, capCents: b.fixedCapCents, cap: `${FIXED_SHARE * 100}%`, of: 'das entradas fixas', over: b.billsCents > b.fixedCapCents, share: pct(b.billsCents, b.fixedBaseCents) },
    everyday: { label: 'Dia a dia', cents: Math.max(0, b.everydayCents), capCents: b.everydayCapCents, cap: `${EVERYDAY_SHARE * 100}%`, of, over: b.everydayCents > b.everydayCapCents, share: share(Math.max(0, b.everydayCents)) },
    save: { label: 'Guardar', cents: saved, capCents: b.saveTargetCents, cap: `${share(b.saveTargetCents)}%`, of, over: false, share: share(saved) },
  };
}

/** Os três lado a lado, pra bater o olho. */
export function PlanTrio({ b }: { b: BudgetSummary }) {
  const { bills, everyday, save } = metersOf(b);
  return (
    <Link to="/orcamento" className="mt-4 grid grid-cols-3 gap-4 active:opacity-60">
      {[bills, everyday, save].map((m) => (
        <span key={m.label} className="block">
          <span className="block text-[14px] text-muted-foreground">{m.label}</span>
          <span className="mt-0.5 block"><span className={cn('text-[22px] font-bold leading-tight', m.over && 'text-bad')}>{m.share}%</span> <span className="whitespace-nowrap text-[14px] text-muted-foreground">de {m.cap}</span></span>
          <span className="mt-2 block h-2 overflow-hidden rounded bg-muted">
            <span className={cn('grow block h-full rounded', m.over ? 'bg-primary' : 'bg-ink')} style={{ width: `${m.capCents > 0 ? Math.min(100, (m.cents / m.capCents) * 100) : 0}%` }} />
          </span>
        </span>
      ))}
    </Link>
  );
}

function Line({ m, note, to, onClick }: { m: Meter; note: string; to?: string; onClick?: () => void }) {
  const top = Math.max(1, m.capCents, m.cents);
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-4 font-semibold"><span>{m.label}</span><span className="shrink-0">{formatBRL(m.cents)}</span></span>
        <span className="relative mt-2 block h-3 rounded-[5px] bg-muted">
          <span className={cn('grow absolute inset-y-0 left-0 rounded-[5px]', m.over ? 'bg-primary' : 'bg-ink')} style={{ width: `${(m.cents / top) * 100}%` }} />
          {m.over && <span aria-hidden="true" className="absolute -inset-y-[4px] w-[3px] rounded bg-ink ring-2 ring-background" style={{ left: `calc(${(m.capCents / top) * 100}% - 1.5px)` }} />}
        </span>
        <span className={cn('mt-2 block text-[15px]', m.over ? 'text-bad' : 'text-muted-foreground')}>{note}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </>
  );
  const line = 'flex w-full items-center gap-2 border-b border-border py-4 text-left active:opacity-60';
  return to ? <Link to={to} className={line}>{body}</Link> : <button type="button" onClick={onClick} className={line}>{body}</button>;
}

/** Um embaixo do outro, com valores e quanto falta pra cada teto. */
export function PlanLines({ b, statement, onSave }: { b: BudgetSummary; statement: string; onSave: () => void }) {
  const { bills, everyday, save } = metersOf(b);
  const limit = (m: Meter) => (m.over ? `${formatBRL(m.cents - m.capCents)} acima de ${m.cap} ${m.of}, que são ${formatBRL(m.capCents)}` : `${m.share}% ${m.of}, o teto é ${m.cap}, ${formatBRL(m.capCents)}`);
  const missing = b.saveTargetCents - save.cents;
  const goal = missing <= 0 ? `Meta de ${formatBRL(b.saveTargetCents)} cumprida` : `Faltam ${formatBRL(missing)} para a meta de ${save.cap}`;
  return (
    <div className="mt-3">
      <Line m={bills} to="/fixos" note={limit(bills)} />
      <Line m={everyday} to={statement} note={limit(everyday)} />
      <Line m={save} onClick={onSave} note={b.saveTargetCents === 0 ? 'Sem meta, toque para pôr uma'
        : b.investedThisMonthCents < 0 ? `${goal}. Neste mês saíram ${formatBRL(-b.investedThisMonthCents)} dos investimentos` : goal} />
    </div>
  );
}
