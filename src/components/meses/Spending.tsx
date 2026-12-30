// Para onde foi o dinheiro do mês, por categoria, com o risco do limite quando existe um.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { spendTx } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import { MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';

const PREVIEW = 6;
export const NO_CATEGORY = 'sem';

interface Slice { id: string; name: string; cents: number; limitCents: number | null }

export function Spending({ month, year, undetailedCents }: { month: number; year: number; undetailedCents: number }) {
  const { transactions, accounts, categoryName, categoryBudgets } = useFinance();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<Slice | null>(null);
  const shown = useLast(open);

  const slices = useMemo<Slice[]>(() => {
    const sum = new Map<string, number>();
    for (const t of spendTx(transactions, accounts)) {
      if (t.refMonth !== month + 1 || t.refYear !== year) continue;
      const id = t.categoryId ?? NO_CATEGORY;
      sum.set(id, (sum.get(id) ?? 0) + t.amountCents);
    }
    const limits = new Map(categoryBudgets.map((b) => [b.categoryId, b.amountCents]));
    return [...sum].filter(([, cents]) => cents > 0).map(([id, cents]) => ({
      id, cents, name: id === NO_CATEGORY ? 'Sem categoria' : categoryName(id), limitCents: limits.get(id) ?? null,
    })).sort((a, b) => b.cents - a.cents);
  }, [transactions, accounts, categoryBudgets, categoryName, month, year]);

  if (slices.length === 0) return null;
  const list = all ? slices : slices.slice(0, PREVIEW);
  const top = Math.max(...slices.map((s) => Math.max(s.cents, s.limitCents ?? 0)));

  return (
    <section>
      <H2>Para onde foi</H2>
      {list.map((s, i) => {
        const over = s.limitCents != null && s.cents > s.limitCents;
        return (
          // a posição é a chave: ao trocar de mês a barra desliza até o novo valor
          <button key={i} type="button" onClick={() => setOpen(s)} className="block w-full py-3 text-left active:opacity-60">
            <span className="flex justify-between gap-4 font-semibold">
              <span className="truncate">{s.name}</span><span className="shrink-0">{formatBRL(s.cents)}</span>
            </span>
            <span className="relative mt-2 block h-2 rounded bg-muted">
              <span className={cn('grow absolute inset-y-0 left-0 rounded', over ? 'bg-primary' : 'bg-ink')} style={{ width: `${(s.cents / top) * 100}%` }} />
              {s.limitCents != null && <span className="absolute -inset-y-[3px] w-[2px] bg-primary" style={{ left: `calc(${(s.limitCents / top) * 100}% - 1px)` }} />}
            </span>
          </button>
        );
      })}
      {undetailedCents > 100 && (
        <p className="mt-2 text-[15px] text-muted-foreground">
          Mais {formatBRL(undetailedCents)} de parcelas antigas que o banco cobrou sem detalhar.
        </p>
      )}
      {list.some((s) => s.limitCents != null) && <p className="mt-2 text-[15px] text-muted-foreground">O risco marca o limite do orçamento.</p>}
      {slices.length > PREVIEW && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver as ${slices.length} categorias`}
        </Button>
      )}

      <Sheet open={!!open} onClose={() => setOpen(null)} title={shown?.name ?? ''}>
        {shown && <CategoryDetail key={shown.id} slice={shown} month={month} year={year} onClose={() => setOpen(null)} />}
      </Sheet>
    </section>
  );
}

function CategoryDetail({ slice, month, year, onClose }: { slice: Slice; month: number; year: number; onClose: () => void }) {
  const { setCategoryBudget, clearCategoryBudget } = useFinance();
  const { toast } = useToast();
  const [limit, setLimit] = useState(slice.limitCents ?? 0);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      if (limit > 0) await setCategoryBudget(slice.id, limit); else await clearCategoryBudget(slice.id);
      toast({ title: limit > 0 ? 'Limite guardado' : 'Limite removido' });
      onClose();
    } catch (err) {
      toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">{formatBRL(slice.cents)} em {MONTHS_PT[month].toLowerCase()}.</p>
      {slice.id !== NO_CATEGORY && (
        <Field label="Limite por mês" hint="Opcional. Aparece como um risco na barra.">
          <MoneyInput valueCents={limit} onChangeCents={setLimit} />
        </Field>
      )}
      <div className="grid gap-2.5">
        {limit !== (slice.limitCents ?? 0) && <Button disabled={busy} onClick={save}>{busy ? 'Salvando…' : limit > 0 ? 'Guardar limite' : 'Tirar limite'}</Button>}
        <Button asChild variant="secondary">
          <Link to={`/extrato?mes=${year}-${String(month + 1).padStart(2, '0')}&tipo=saida&categoria=${slice.id}`}>Ver no extrato</Link>
        </Button>
      </div>
    </div>
  );
}
