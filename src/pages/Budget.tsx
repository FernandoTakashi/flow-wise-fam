// Orçamento: quanto ainda dá para gastar em valor real, os três tetos do mês e o que fazer a respeito.
import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CircleDashed } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { BigMoney } from '@/components/BigMoney';
import { CategorySheet, type CategoryRef } from '@/components/CategorySheet';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { PageHeader, PageLoading } from '@/components/PageHeader';
import { AdviceList } from '@/components/plan/AdviceList';
import { LooseRow } from '@/components/plan/Classify';
import { PlanLines } from '@/components/plan/Meters';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { type Available, type BudgetRow, type BudgetSummary, perDayText } from '@/core';
import { useRun } from '@/hooks/use-run';
import { useCategoryIcon } from '@/hooks/use-category-icon';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const PREVIEW = 7;
type When = 'past' | 'now' | 'future';

export default function Budget() {
  const { loading, today, selectedMonth, budgetSummary, available, advice } = useFinance();
  // o nome do mês troca na hora; as contas acompanham quando dá tempo
  const { month, year } = useDeferredValue(selectedMonth);
  const b = useMemo(() => budgetSummary(month, year), [budgetSummary, month, year]);
  const can = useMemo(() => available(month, year), [available, month, year]);
  const tips = useMemo(() => advice(), [advice]);
  const [params] = useSearchParams();
  const [saving, setSaving] = useState(params.get('guardar') === '1');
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
          {can ? <CanSpend a={can} mes={mes} now={when === 'now'} today={today} /> : (
            <>
              <p className="font-semibold">{b.leftCents < 0 ? 'O dia a dia passou do que cabia' : 'Sobrou do dia a dia'}</p>
              <BigMoney cents={Math.abs(b.leftCents)} className={cn(b.leftCents < 0 && 'text-primary')} />
              <p className="mt-2 max-w-[46ch] text-[15px] text-muted-foreground">{explain(b)}</p>
            </>
          )}
          <PlanLines b={b} statement={`/extrato?${ref}&tipo=saida`} onSave={() => setSaving(true)} />
          <Link to={when === 'future' ? '/fixos' : `/extrato?${ref}&tipo=entrada`} className="mt-3 flex min-h-[44px] items-center text-[15px] text-muted-foreground active:opacity-60">
            <span>
              {when === 'future' ? 'Entra' : 'Entrou'} em {mes}: <span className="whitespace-nowrap font-semibold text-foreground underline underline-offset-4">{formatBRL(b.incomeCents)}</span>
              {b.fixedBaseCents !== b.incomeCents && <>. Só de entradas fixas: <span className="whitespace-nowrap font-semibold text-foreground">{formatBRL(b.fixedBaseCents)}</span></>}
            </span>
          </Link>
        </>
      ) : (
        <>
          <p className="font-semibold">Gasto no dia a dia</p>
          <BigMoney cents={b.everydayCents} />
          <p className="mt-2 text-[15px] text-muted-foreground">Nenhuma entrada em {mes} ainda. <Link to="/fixos" className="font-semibold text-foreground underline underline-offset-4">Cadastre o salário</Link> e o app diz quanto cabe.</p>
        </>
      )}
      <section>
        {when === 'now' && tips.length > 0 && <H2>O que dá para fazer</H2>}
        <div className="mt-3">
          <LooseRow month={month} year={year} />
          {when === 'now' && <AdviceList list={tips} onSave={() => setSaving(true)} />}
        </div>
      </section>
      {b.rows.length > 0 && <Categories b={b} month={month} year={year} when={when} />}
      <Sheet open={saving} onClose={() => setSaving(false)} title="Guardar por mês">
        {saving && <SaveGoal b={b} mes={mes} onClose={() => setSaving(false)} />}
      </Sheet>
    </div>
  );
}

/** Quanto dá para gastar e as duas contas que decidem isso: vale a menor. */
function CanSpend({ a, mes, now, today }: { a: Available; mes: string; now: boolean; today: string }) {
  const ok = a.cents > 0;
  const label = ok ? `${now ? 'Ainda dá' : 'Dá'} para gastar em ${mes}` : a.by === 'cash' ? 'Não dá para gastar mais, falta' : 'Não dá para gastar mais, passou';
  const back = a.backISO ? `Sem gasto novo, volta a sobrar em ${formatDayMonthShort(a.backISO)}.` : 'Nos próximos meses ainda não volta a sobrar.';
  const note = ok ? (a.by === 'plan' && now && perDayText(a.cents, today) ? `Vale o menor dos dois${perDayText(a.cents, today)}.` : 'Vale o menor dos dois.')
    : a.by === 'cash' ? back : a.cashCents === null ? 'O dia a dia já usou tudo que cabia no mês.' : 'Ainda há dinheiro nas contas, mas o dia a dia já usou tudo que cabia no mês.';
  const row = (name: string, sub: string, cents: number) => (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-3">
      <span className="min-w-0"><span className="block font-semibold">{name}</span><span className="block text-[15px] text-muted-foreground">{sub}</span></span>
      <span className={cn('shrink-0 font-semibold', cents < 0 && 'text-bad')}>{cents < 0 ? '- ' : ''}{formatBRL(Math.abs(cents))}</span>
    </div>
  );
  return (
    <>
      <p className="font-semibold">{label}</p>
      <BigMoney cents={Math.abs(a.cents)} className={cn(!ok && 'text-primary')} />
      <p className="mt-2 max-w-[46ch] text-[15px] text-muted-foreground">{note}</p>
      <div className="mt-3">
        {a.cashCents !== null && row('Nas contas', a.cashCents < 0 && a.tightISO ? `depois de tudo que sai até ${formatDayMonthShort(a.tightISO)}` : 'depois das contas fixas, faturas e parcelas', a.cashCents)}
        {a.planCents !== null && row('No orçamento', 'o que ainda cabe no dia a dia', a.planCents)}
      </div>
      <h2 className="mt-9 text-[22px]">Os três tetos</h2>
    </>
  );
}

function explain(b: BudgetSummary): string {
  if (b.roomCents === 0) return 'As contas fixas e o que era para guardar já tomavam a renda toda.';
  return b.roomCents < b.everydayCapCents ? `Cabiam ${formatBRL(b.roomCents)}: as contas fixas e o que era para guardar apertaram os 30%.` : `Cabiam 30% do que entrou, ${formatBRL(b.roomCents)}.`;
}

function Categories({ b, month, year, when }: { b: BudgetSummary; month: number; year: number; when: When }) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CategoryRef | null>(null);
  const compare = when !== 'future';
  // num mês que ainda não chegou, só interessa o que já tem valor
  const rows = compare ? b.rows : b.rows.filter((r) => r.spentCents > 0);
  const top = Math.max(1, ...rows.map((r) => Math.max(r.spentCents, compare ? r.limitCents ?? 0 : 0)));
  if (rows.length === 0) return null;
  return (
    <section>
      <H2>{compare ? 'Onde foi mais dinheiro' : 'Já comprometido'}</H2>
      {compare && rows.some((r) => r.limitCents != null) && <p className="text-[15px] text-muted-foreground">O risco marca o limite que você pôs.</p>}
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
  const iconOf = useCategoryIcon();
  const Icon = r.categoryId ? iconOf(r.categoryId) : CircleDashed;
  const mark = compare ? r.limitCents : null;
  const over = compare && r.overCents > 0;
  const width = (cents: number) => `${(cents / top) * 100}%`;
  const note = !compare || r.limitCents == null ? ''
    : over ? `${formatBRL(r.overCents)} acima do limite` : `cabem mais ${formatBRL(r.limitCents - r.spentCents)} no limite`;
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-[13px] py-3 text-left active:opacity-60">
      <span aria-hidden="true" className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted"><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-4 font-semibold"><span className="truncate">{r.name}</span><span className="shrink-0">{formatBRL(r.spentCents)}</span></span>
        <span className="relative mt-1.5 block h-2 rounded bg-muted">
          <span className={cn('grow absolute inset-y-0 left-0 rounded', over ? 'bg-primary' : 'bg-ink')} style={{ width: width(r.spentCents) }} />
          {mark != null && mark > 0 && <span className="absolute -inset-y-[4px] w-[3px] rounded bg-ink ring-2 ring-background" style={{ left: `calc(${width(mark)} - 1.5px)` }} />}
        </span>
        <span className={cn('block text-[14px]', (note || r.fixedCents > 0) && 'mt-1.5', over ? 'text-bad' : 'text-muted-foreground')}>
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
        {saved > 0 ? `Em ${mes} você já guardou ${formatBRL(saved)}.` : saved < 0 ? `Em ${mes} saíram ${formatBRL(-saved)} dos investimentos.` : `Em ${mes} nada foi para os investimentos.`}
      </p>
      <Field label="Quanto guardar por mês" hint={`Sugestão: 20% da renda do mês, ${formatBRL(b.suggestedSaveCents)}`}><MoneyInput valueCents={amount} onChangeCents={setAmount} /></Field>
      <div className="grid gap-2.5">
        <Button disabled={busy || amount === b.saveTargetCents} onClick={() => save(amount, amount > 0 ? 'Meta guardada' : 'Sem meta de guardar')}>{busy ? 'Salvando…' : 'Salvar'}</Button>
        {b.saveTargetCents !== b.suggestedSaveCents && <Button variant="secondary" disabled={busy} onClick={() => save(null, 'Voltou para a sugestão')}>Usar a sugestão</Button>}
      </div>
    </div>
  );
}
