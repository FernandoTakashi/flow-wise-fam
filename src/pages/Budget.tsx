// Orçamento 50/30/20: quanto cabe em necessidade, desejo e poupança.
import { useMemo, useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { EmptyState, PageHeader, PageLoading } from '@/components/PageHeader';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import type { CategoryBudgetRow } from '@/core';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { BudgetGroup } from '@/types';

const GROUPS: [BudgetGroup, string][] = [['necessidade', 'Necessidade'], ['desejo', 'Desejo']];

export default function Budget() {
  const { loading, selectedMonth, budgetSummary, setCategoryBudget, clearCategoryBudget, updateCategory } = useFinance();
  const { toast } = useToast();
  const { month, year } = selectedMonth;
  const b = useMemo(() => budgetSummary(month, year), [budgetSummary, month, year]);

  const [editing, setEditing] = useState<CategoryBudgetRow | null>(null);
  const shown = useLast(editing);
  const [amount, setAmount] = useState(0);
  const [groupChoice, setGroupChoice] = useState<BudgetGroup | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <PageLoading />;

  const openEdit = (c: CategoryBudgetRow) => {
    setEditing(c); setAmount(c.budgetCents); setGroupChoice(c.group);
  };

  const classify = async (categoryId: string, group: BudgetGroup) => {
    try {
      await updateCategory(categoryId, { budgetGroup: group });
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    }
  };

  const saveBudget = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      if (!editing.fixed && groupChoice && groupChoice !== editing.group) {
        await classify(editing.categoryId, groupChoice);
      }
      if (amount > 0) await setCategoryBudget(editing.categoryId, amount);
      toast({ title: 'Orçamento salvo' });
      setEditing(null);
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const resetToSuggestion = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await clearCategoryBudget(editing.categoryId);
      toast({ title: 'Voltou para a sugestão' });
      setEditing(null);
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const unclassified = b.categories.filter((c) => c.group == null);
  const necessidade = b.categories.filter((c) => c.group === 'necessidade');
  const desejo = b.categories.filter((c) => c.group === 'desejo');

  const saved = b.investedThisMonthCents;

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Orçamento" month />
      {b.fixedIncomeCents === 0 ? (
        <EmptyState title="Falta uma renda fixa" hint="Cadastre o salário em Contas fixas e o orçamento se calcula sozinho." />
      ) : (
        <>
          <p className="max-w-[56ch] text-muted-foreground">
            Metade da renda fixa para necessidade, 20% guardado e o resto para desejo. Toque numa categoria para mudar o limite dela.
          </p>
          <div className="mt-4 divide-y divide-border">
            <Group label="Necessidade" spent={b.necessidadeSpentCents} budget={b.necessidadeBudgetCents}
              note={b.necessidadeBudgetCents > b.fixedIncomeCents * 0.5 ? `O limite passa da metade da renda, ${formatBRL(b.fixedIncomeCents * 0.5)}` : `O limite cabe na metade da renda, ${formatBRL(b.fixedIncomeCents * 0.5)}`} />
            <Group label="Desejo" spent={b.desejoSpentCents} budget={b.desejoBudgetCents}
              note={b.desejoSqueezed ? 'Os fixos já ocupam a renda: não sobra para desejo' : `Sobram ${formatBRL(b.desejoTargetCents)} para desejo`} />
            <Group label="Guardado" good spent={Math.max(0, saved)} budget={b.poupancaTargetCents}
              note={saved < 0 ? `Saiu mais do que entrou: ${formatBRL(-saved)}` : 'Meta de 20% da renda'} />
          </div>
          <CategoryList title="Necessidade" rows={necessidade} onEdit={openEdit} />
          <CategoryList title="Desejo" rows={desejo} onEdit={openEdit} />
          <CategoryList title="Sem grupo" hint="Opcional: toque para dizer se é necessidade ou desejo." rows={unclassified} onEdit={openEdit} />
        </>
      )}

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={shown?.name ?? ''}>
        {shown && (
          <div className="space-y-5 pt-2">
            {shown.fixed ? <p className="text-muted-foreground">Tem conta fixa, então conta como necessidade.</p> : (
              <div className="flex gap-2">
                {GROUPS.map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={groupChoice === key} onClick={() => setGroupChoice(key)}
                    className={cn('h-11 rounded-full px-[17px] font-semibold transition-colors', groupChoice === key ? 'bg-ink text-white' : 'bg-muted')}>{label}</button>
                ))}
              </div>
            )}
            <Field label="Limite por mês" hint={`Média dos últimos 3 meses: ${formatBRL(shown.suggestedCents)}`}>
              <MoneyInput valueCents={amount} onChangeCents={setAmount} />
            </Field>
            <div className="grid gap-2.5">
              <Button onClick={saveBudget} disabled={busy || (amount <= 0 && groupChoice === shown.group)}>Salvar</Button>
              <Button variant="secondary" onClick={resetToSuggestion} disabled={busy}>Usar a média</Button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.min(100, (part / whole) * 100) : part > 0 ? 100 : 0);

function Group({ label, spent, budget, note, good }: { label: string; spent: number; budget: number; note: string; good?: boolean }) {
  return (
    <div className="py-4">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">{label}</span>
        <span className="text-[15px] text-muted-foreground"><span className="text-[20px] font-bold text-foreground">{formatBRL(spent)}</span> de {formatBRL(budget)}</span>
      </div>
      <div className="my-2 h-2 overflow-hidden rounded bg-muted">
        <div className={cn('grow h-full rounded', good ? 'bg-good' : spent > budget ? 'bg-primary' : 'bg-ink')} style={{ width: `${pct(spent, budget)}%` }} />
      </div>
      <p className="text-[14px] text-muted-foreground">{note}</p>
    </div>
  );
}

function CategoryList({ title, hint, rows, onEdit }: { title: string; hint?: string; rows: CategoryBudgetRow[]; onEdit: (c: CategoryBudgetRow) => void }) {
  if (rows.length === 0) return null;
  return (
    <section>
      <H2>{title}</H2>
      {hint && <p className="mb-1 text-[15px] text-muted-foreground">{hint}</p>}
      {rows.map((c) => {
        const over = c.spentCents > c.budgetCents;
        return (
          <button key={c.categoryId} type="button" onClick={() => onEdit(c)} className="block w-full py-3 text-left active:opacity-60">
            <span className="flex justify-between gap-4">
              <span className="truncate font-semibold">{c.name}</span>
              <span className="shrink-0 text-muted-foreground"><span className={cn('font-semibold', over ? 'text-bad' : 'text-foreground')}>{formatBRL(c.spentCents)}</span> de {formatBRL(c.budgetCents)}</span>
            </span>
            <span className="mt-2 block h-2 overflow-hidden rounded bg-muted">
              <span className={cn('grow block h-full rounded', over ? 'bg-primary' : 'bg-ink')} style={{ width: `${pct(c.spentCents, c.budgetCents)}%` }} />
            </span>
          </button>
        );
      })}
    </section>
  );
}
