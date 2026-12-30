// Uma categoria por dentro: como vem mês a mês e, se a pessoa quiser, um limite.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { categoryHistory, looseCents, spendTx, topPlaces } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useRun } from '@/hooks/use-run';
import { MONTHS_PT, MONTHS_PT_SHORT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { Field } from './Field';
import { MoneyInput } from './MoneyInput';
import { ClassifySheet } from './plan/Classify';
import { Sheet } from './Sheet';
import { Button } from './ui/button';

/** `id` nulo = gasto sem categoria */
export interface CategoryRef { id: string | null; name: string }

const MONTHS = 5;
const CHART = 104;
const PLACES = 4;
/** o limite sugerido fica um pouco abaixo do costume */
const TRIM = 0.9;
const whole = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export function CategorySheet({ category, month, year, onClose }: {
  category: CategoryRef | null; month: number; year: number; onClose: () => void;
}) {
  const shown = useLast(category);
  return (
    <Sheet open={!!category} onClose={onClose} title={shown?.name ?? ''}>
      {shown && <Detail key={shown.id ?? 'sem'} category={shown} month={month} year={year} onClose={onClose} />}
    </Sheet>
  );
}

function Detail({ category, month, year, onClose }: { category: CategoryRef; month: number; year: number; onClose: () => void }) {
  const { transactions, accounts, categoryBudgets, setCategoryBudget, clearCategoryBudget, looseSpending } = useFinance();
  const [classifying, setClassifying] = useState(false);
  const saved = categoryBudgets.find((b) => b.categoryId === category.id)?.amountCents ?? 0;
  const [limit, setLimit] = useState(saved);
  const { busy, run } = useRun();
  const history = useMemo(() => categoryHistory({ transactions, accounts }, category.id, month, year, MONTHS), [transactions, accounts, category.id, month, year]);
  const top = Math.max(1, limit, ...history.map((h) => h.cents));
  const cents = history[MONTHS - 1].cents;
  const mes = `${year}-${String(month + 1).padStart(2, '0')}`;
  const places = useMemo(() => topPlaces(spendTx(transactions, accounts)
    .filter((t) => (t.categoryId ?? null) === category.id && t.refMonth === month + 1 && t.refYear === year)).slice(0, PLACES), [transactions, accounts, category.id, month, year]);
  // só em "Outros" e "Sem categoria" sobra gasto que o app não reconheceu
  const loose = looseSpending(month, year).filter((g) => g.txs.some((t) => (t.categoryId ?? null) === category.id));
  const before = history.slice(0, -1).filter((h) => h.cents > 0);
  const suggested = before.length > 0 ? Math.round((before.reduce((s, h) => s + h.cents, 0) / before.length) * TRIM / 1000) * 1000 : 0;

  const save = async () => {
    const id = category.id!;
    if (await run(() => (limit > 0 ? setCategoryBudget(id, limit) : clearCategoryBudget(id)), limit > 0 ? 'Limite guardado' : 'Limite removido')) onClose();
  };

  return (
    <div className="space-y-6">
      <div>
        <div className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(cents)}</div>
        <p className="text-[15px] text-muted-foreground">em {MONTHS_PT[month].toLowerCase()}</p>
      </div>
      <div className="relative grid gap-2" style={{ gridTemplateColumns: `repeat(${MONTHS}, 1fr)` }}>
        {limit > 0 && <span aria-hidden="true" className="absolute inset-x-0 z-10 h-[2px] bg-primary transition-[bottom] duration-300" style={{ bottom: 24 + (limit / top) * CHART }} />}
        {history.map((h, i) => (
          <div key={i} className="text-center" title={`${MONTHS_PT[h.month]} de ${h.year}: ${formatBRL(h.cents)}`}>
            <div className="flex flex-col justify-end" style={{ height: CHART + 22 }}>
              <span className={cn('relative z-20 mx-auto bg-background px-1 text-[13px]', i === MONTHS - 1 ? 'font-semibold' : 'text-muted-foreground')}>{whole.format(h.cents / 100)}</span>
              <span className={cn('strip-bar mx-auto block w-full max-w-[52px] rounded-t-[6px]', i === MONTHS - 1 ? 'bg-ink' : 'bg-[#D6CCC5]')} style={{ height: Math.max(2, (h.cents / top) * CHART), ['--d' as string]: i }} />
            </div>
            <span className="block h-6 pt-1 text-[14px] leading-none text-muted-foreground">{MONTHS_PT_SHORT[h.month]}</span>
          </div>
        ))}
      </div>
      {loose.length > 0 && (
        <Button className="w-full" onClick={() => setClassifying(true)}>Dizer o que foram {formatBRL(looseCents(loose))}</Button>
      )}
      {places.length > 0 && (
        <div>
          <h3 className="font-sans text-[15px] font-semibold tracking-normal text-muted-foreground">Onde foi mais</h3>
          {places.map((p) => (
            <Link key={p.key} to={`/extrato?mes=${mes}&tipo=saida&categoria=${category.id ?? 'sem'}&busca=${encodeURIComponent(p.name)}`}
              className="flex min-h-[48px] items-center justify-between gap-4 border-b border-border active:opacity-60">
              <span className="min-w-0 truncate font-semibold">{p.name}{p.count > 1 && <span className="font-medium text-muted-foreground"> {p.count} vezes</span>}</span>
              <span className="shrink-0 font-semibold">{formatBRL(p.cents)}</span>
            </Link>
          ))}
        </div>
      )}
      {category.id && (
        <Field label="Limite por mês" hint="Opcional. Sem limite, o Orçamento compara com o que você costuma gastar.">
          <MoneyInput valueCents={limit} onChangeCents={setLimit} />
        </Field>
      )}
      {category.id && suggested > 0 && limit === 0 && (
        <button type="button" onClick={() => setLimit(suggested)} className="-mt-3 block min-h-[44px] text-left font-semibold underline underline-offset-4">
          Usar {formatBRL(suggested)}, 10% menos que o costume
        </button>
      )}
      <div className="grid gap-2.5">
        {limit !== saved && <Button disabled={busy} onClick={save}>{busy ? 'Salvando…' : limit > 0 ? 'Guardar limite' : 'Tirar limite'}</Button>}
        <Button asChild variant="secondary">
          <Link to={`/extrato?mes=${mes}&tipo=saida&categoria=${category.id ?? 'sem'}`}>Ver no extrato</Link>
        </Button>
      </div>
      <ClassifySheet open={classifying} month={month} year={year} onClose={() => setClassifying(false)} />
    </div>
  );
}
