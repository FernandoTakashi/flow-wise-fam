// Orçamento: quanto ainda cabe no dia a dia. Ninguém precisa classificar nem pôr limite.
import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, CircleDashed, Tag } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { BigMoney } from '@/components/BigMoney';
import { CategorySheet, type CategoryRef } from '@/components/CategorySheet';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { PageHeader, PageLoading } from '@/components/PageHeader';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import type { BudgetRow, BudgetSummary } from '@/core';
import { useRun } from '@/hooks/use-run';
import { iconFor } from '@/lib/icons';
import { MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const PREVIEW = 7;
type When = 'past' | 'now' | 'future';

export default function Budget() {
  const { loading, today, selectedMonth, budgetSummary } = useFinance();
  // o nome do mês troca na hora; as contas acompanham quando dá tempo
  const { month, year } = useDeferredValue(selectedMonth);
  const b = useMemo(() => budgetSummary(month, year), [budgetSummary, month, year]);
  const [saving, setSaving] = useState(false);
  if (loading) return <PageLoading />;

  const [ty, tm] = today.split('-').map(Number);
  const at = year * 12 + month - (ty * 12 + tm - 1);
  const when: When = at < 0 ? 'past' : at > 0 ? 'future' : 'now';
  const mes = MONTHS_PT[month].toLowerCase();
  const ref = `mes=${year}-${String(month + 1).padStart(2, '0')}`;

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Orçamento" month />
      {b.incomeCents > 0 ? (
        <>
          <p className="font-semibold">{b.leftCents < 0 ? (when === 'past' ? 'Passou do que cabia' : 'Já passou do que cabe') : when === 'past' ? 'Sobrou do dia a dia' : 'Ainda cabe no dia a dia'}</p>
          <BigMoney cents={b.leftCents} className={cn(b.leftCents < 0 && 'text-primary')} />
          <p className="mt-2 max-w-[46ch] text-[15px] text-muted-foreground">{explain(b, when, mes)}</p>
          <Split b={b} />
          <div className="mt-3">
            <Part to={when === 'future' ? undefined : `/extrato?${ref}&tipo=entrada`} label={when === 'past' ? 'Entrou' : 'Entradas do mês'} cents={b.incomeCents} />
            <Part to="/fixos" color="bg-ink" label="Contas fixas" cents={-b.billsCents} />
            <Part onClick={() => setSaving(true)} color="bg-[#BDB0A7]" label="Guardar" cents={-b.saveTargetCents}
              hint={b.saveTargetCents === 0 ? 'Sem meta, toque para pôr uma' : b.saveTargetCents === b.suggestedSaveCents ? '20% da renda fixa, toque para mudar' : undefined} />
            <Part color="bg-primary" label={when === 'future' ? 'Parcelas que já se sabe' : 'Dia a dia'} cents={-b.everydayCents} />
          </div>
        </>
      ) : (
        <>
          <p className="font-semibold">Gasto no dia a dia</p>
          <BigMoney cents={b.everydayCents} />
          <p className="mt-2 text-[15px] text-muted-foreground">Nenhuma entrada em {mes} ainda. <Link to="/fixos" className="font-semibold text-foreground underline underline-offset-4">Cadastre o salário</Link> e o app diz quanto cabe.</p>
        </>
      )}
      {b.rows.length > 0 && <Categories b={b} month={month} year={year} when={when} />}
      <Sheet open={saving} onClose={() => setSaving(false)} title="Guardar por mês">
        {saving && <SaveGoal b={b} mes={mes} onClose={() => setSaving(false)} />}
      </Sheet>
    </div>
  );
}

function explain(b: BudgetSummary, when: When, mes: string): string {
  if (b.billsCents + b.saveTargetCents > b.incomeCents) return `As contas fixas e o que é para guardar já passam do que entra em ${mes}.`;
  if (when === 'future') return 'É o que sobra depois das contas fixas, do que é para guardar e das parcelas já conhecidas.';
  // o que mais pesou acima do costume, sem culpar o que é só um pouquinho
  const names = [...b.rows].filter((r) => r.overCents > 0 && r.categoryId).sort((x, y) => y.overCents - x.overCents).slice(0, 2).map((r) => r.name);
  if (b.leftCents >= 0) return `De ${formatBRL(b.roomCents)} que cabiam, depois das contas fixas e do que é para guardar.`;
  return names.length > 0 ? `O que mais saiu do costume: ${names.join(' e ')}.` : `Cabiam ${formatBRL(b.roomCents)}, depois das contas fixas e do que é para guardar.`;
}

/** O mês numa barra só: o que já tem dono, o que foi no dia a dia e o que ainda está livre. */
function Split({ b }: { b: BudgetSummary }) {
  const used = b.billsCents + b.saveTargetCents + Math.max(0, b.everydayCents);
  const total = Math.max(b.incomeCents, used);
  const width = (cents: number) => `${(cents / total) * 100}%`;
  const over = used > b.incomeCents;
  return (
    <div className="mt-6">
      <div className="relative">
        <div className="flex h-11 gap-[2px] overflow-hidden rounded-[14px]" role="img"
          aria-label={`De ${formatBRL(b.incomeCents)}: ${formatBRL(b.billsCents)} de contas fixas, ${formatBRL(b.saveTargetCents)} para guardar e ${formatBRL(b.everydayCents)} no dia a dia`}>
          {[[b.billsCents, 'bg-ink'], [b.saveTargetCents, 'bg-[#BDB0A7]'], [Math.max(0, b.everydayCents), 'bg-primary']].map(([cents, tone]) => (
            Number(cents) > 0 && <span key={tone} className={cn('grow shrink-0', tone)} style={{ width: width(Number(cents)) }} />
          ))}
          <span className="min-w-0 flex-1 bg-muted" />
        </div>
        {over && <span aria-hidden="true" className="absolute -bottom-1.5 -top-1.5 w-[3px] -translate-x-1/2 rounded bg-ink ring-2 ring-background" style={{ left: width(b.incomeCents) }} />}
      </div>
      {over && <p className={cn('mt-3 text-[14px] text-muted-foreground', b.incomeCents / total > 0.5 && 'text-right')}>O risco marca tudo que entrou.</p>}
    </div>
  );
}

function Part({ to, onClick, color, label, hint, cents }: { to?: string; onClick?: () => void; color?: string; label: string; hint?: string; cents: number }) {
  const body = (
    <>
      {color ? <span aria-hidden="true" className={cn('h-3 w-3 shrink-0 rounded-[4px]', color)} /> : <span className="w-3 shrink-0" />}
      <span className="min-w-0 flex-1"><span className="block font-semibold">{label}</span>{hint && <span className="block text-[14px] text-muted-foreground">{hint}</span>}</span>
      <span className="shrink-0 font-semibold">{cents < 0 ? '− ' : ''}{formatBRL(Math.abs(cents))}</span>
      {to || onClick ? <ChevronRight aria-hidden="true" className="-ml-1 h-5 w-5 shrink-0 text-muted-foreground" /> : <span className="-ml-1 w-5 shrink-0" />}
    </>
  );
  const line = 'flex min-h-[54px] w-full items-center gap-3 border-b border-border py-2 text-left';
  if (to) return <Link to={to} className={cn(line, 'active:opacity-60')}>{body}</Link>;
  return onClick ? <button type="button" onClick={onClick} className={cn(line, 'active:opacity-60')}>{body}</button> : <div className={line}>{body}</div>;
}

function Categories({ b, month, year, when }: { b: BudgetSummary; month: number; year: number; when: When }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CategoryRef | null>(null);
  const compare = when !== 'future';
  // num mês que ainda não chegou, só interessa o que já tem valor
  const rows = compare ? b.rows : b.rows.filter((r) => r.spentCents > 0);
  const top = Math.max(1, ...rows.map((r) => Math.max(r.spentCents, compare ? r.limitCents ?? r.normalCents ?? 0 : 0)));
  if (rows.length === 0) return null;
  return (
    <section>
      <H2>{compare ? 'Por categoria' : 'Já comprometido'}</H2>
      {compare && <p className="text-[15px] text-muted-foreground">O risco marca quanto você costuma gastar ou, se você pôs, o limite.</p>}
      {(all ? rows : rows.slice(0, PREVIEW)).map((r) => (
        <CategoryRow key={r.categoryId ?? 'sem'} r={r} top={top} compare={compare} onClick={() => setOpen({ id: r.categoryId, name: r.name })} />
      ))}
      {rows.length > PREVIEW && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>{all ? 'Ver menos' : `Ver as ${rows.length} categorias`}</Button>
      )}
      {b.undetailedCents > 100 && <p className="mt-4 text-[15px] text-muted-foreground">Mais {formatBRL(b.undetailedCents)} nas faturas que o banco ainda não detalhou.</p>}
      <CategorySheet category={open} month={month} year={year} onClose={() => setOpen(null)} />
    </section>
  );
}

function CategoryRow({ r, top, compare, onClick }: { r: BudgetRow; top: number; compare: boolean; onClick: () => void }) {
  const Icon = r.categoryId ? iconFor(r.name)?.Icon ?? Tag : CircleDashed;
  const mark = compare ? r.limitCents ?? r.normalCents : null;
  const over = compare && r.overCents > 0;
  const width = (cents: number) => `${(cents / top) * 100}%`;
  const note = !compare ? '' : r.limitCents != null
    ? over ? `${formatBRL(r.overCents)} acima do limite` : `cabem mais ${formatBRL(r.limitCents - r.spentCents)} no limite`
    : over ? `${formatBRL(r.overCents)} acima do costume` : r.normalCents == null ? '' : r.spentCents > r.normalCents ? 'perto do costume' : 'dentro do costume';
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-[13px] py-3 text-left active:opacity-60">
      <span aria-hidden="true" className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted"><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-4 font-semibold"><span className="truncate">{r.name}</span><span className="shrink-0">{formatBRL(r.spentCents)}</span></span>
        <span className="relative mt-1.5 block h-2 rounded bg-muted">
          <span className={cn('grow absolute inset-y-0 left-0 rounded', over ? 'bg-primary' : 'bg-ink')} style={{ width: width(r.spentCents) }} />
          {mark != null && mark > 0 && <span className="absolute -inset-y-[4px] w-[3px] rounded bg-ink ring-2 ring-background" style={{ left: `calc(${width(mark)} - 1.5px)` }} />}
        </span>
        <span className={cn('mt-1.5 block text-[14px]', over ? 'text-bad' : 'text-muted-foreground')}>
          {note}{r.fixedCents > 0 && <span className="text-muted-foreground">{note ? ', ' : ''}{formatBRL(r.fixedCents)} de conta fixa</span>}
        </span>
      </span>
    </button>
  );
}

function SaveGoal({ b, mes, onClose }: { b: BudgetSummary; mes: string; onClose: () => void }) {
  const { setSaveGoal } = useFinance();
  const { busy, run } = useRun();
  const [amount, setAmount] = useState(b.saveTargetCents);
  const saved = b.investedThisMonthCents;
  const save = async (cents: number | null, done: string) => { if (await run(() => setSaveGoal(cents), done)) onClose(); };
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">
        {saved > 0 ? `Em ${mes} você já guardou ${formatBRL(saved)}.` : saved < 0 ? `Em ${mes} saíram ${formatBRL(-saved)} dos investimentos.` : `Em ${mes} nada foi para os investimentos.`} Esse valor sai do que cabe no dia a dia.
      </p>
      <Field label="Quanto guardar por mês" hint={`Sugestão: 20% da renda fixa, ${formatBRL(b.suggestedSaveCents)}`}><MoneyInput valueCents={amount} onChangeCents={setAmount} /></Field>
      <div className="grid gap-2.5">
        <Button disabled={busy || amount === b.saveTargetCents} onClick={() => save(amount, amount > 0 ? 'Meta guardada' : 'Sem meta de guardar')}>{busy ? 'Salvando…' : 'Salvar'}</Button>
        {b.saveTargetCents !== b.suggestedSaveCents && <Button variant="secondary" disabled={busy} onClick={() => save(null, 'Voltou para a sugestão')}>Usar a sugestão</Button>}
      </div>
    </div>
  );
}
