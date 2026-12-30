// Para onde foi o dinheiro do mês, por categoria.
import { useMemo, useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { spendTx } from '@/core';
import { formatBRL } from '@/lib/money';
import { CategorySheet, type CategoryRef } from '@/components/CategorySheet';
import { H2 } from '@/components/Row';
import { Button } from '@/components/ui/button';

const PREVIEW = 6;

interface Slice extends CategoryRef { cents: number }

export function Spending({ month, year, undetailedCents }: { month: number; year: number; undetailedCents: number }) {
  const { transactions, accounts, categoryName } = useFinance();
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<CategoryRef | null>(null);

  const slices = useMemo<Slice[]>(() => {
    const sum = new Map<string | null, number>();
    for (const t of spendTx(transactions, accounts)) {
      if (t.refMonth !== month + 1 || t.refYear !== year) continue;
      const id = t.categoryId ?? null;
      sum.set(id, (sum.get(id) ?? 0) + t.amountCents);
    }
    return [...sum].filter(([, cents]) => cents > 0).map(([id, cents]) => ({
      id, cents, name: id ? categoryName(id) : 'Sem categoria',
    })).sort((a, b) => b.cents - a.cents);
  }, [transactions, accounts, categoryName, month, year]);

  if (slices.length === 0) return null;
  const list = all ? slices : slices.slice(0, PREVIEW);
  const top = slices[0].cents;

  return (
    <section>
      <H2>Para onde foi</H2>
      {list.map((s, i) => (
          // a posição é a chave: ao trocar de mês a barra desliza até o novo valor
          <button key={i} type="button" onClick={() => setOpen(s)} className="block w-full py-3 text-left active:opacity-60">
            <span className="flex justify-between gap-4 font-semibold">
              <span className="truncate">{s.name}</span><span className="shrink-0">{formatBRL(s.cents)}</span>
            </span>
            <span className="mt-2 block h-2 rounded bg-muted"><span className="grow block h-full rounded bg-ink" style={{ width: `${(s.cents / top) * 100}%` }} /></span>
          </button>
      ))}
      {undetailedCents > 100 && (
        <p className="mt-2 text-[15px] text-muted-foreground">
          Mais {formatBRL(undetailedCents)} de parcelas antigas que o banco cobrou sem detalhar.
        </p>
      )}
      {slices.length > PREVIEW && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver as ${slices.length} categorias`}
        </Button>
      )}

      <CategorySheet category={open} month={month} year={year} onClose={() => setOpen(null)} />
    </section>
  );
}
