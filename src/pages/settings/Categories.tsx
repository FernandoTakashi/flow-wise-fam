import { useMemo, useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { allTheirs } from '@/core';
import { CategoryForm } from '@/components/CategoryForm';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { NavRow } from '@/components/ListRow';
import { EmptyState, PageHeader } from '@/components/PageHeader';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { categoryIcon } from '@/hooks/use-category-icon';
import { useLast } from '@/hooks/use-last';
import { useRun } from '@/hooks/use-run';
import { cn } from '@/lib/utils';
import { missingCarCategories, olderCarSpending } from '@/lib/carCategories';
import { apiFetch } from '@/lib/api';
import type { Category, CategoryKind } from '@/types';

const KINDS: [CategoryKind, string][] = [['expense', 'Saídas'], ['income', 'Entradas']];

export function Categories() {
  const { activeCategories, accounts, transactions, deleteCategory } = useFinance();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [open, setOpen] = useState<Category | 'nova' | null>(null);
  const shown = useLast(open);
  const uses = useMemo(() => {
    const n = new Map<string, number>();
    const theirs = allTheirs(accounts);
    for (const t of transactions) if (t.categoryId && !theirs(t)) n.set(t.categoryId, (n.get(t.categoryId) ?? 0) + 1);
    return n;
  }, [transactions, accounts]);
  const list = activeCategories.filter((c) => c.kind === kind).sort((a, b) => (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0));
  const close = () => setOpen(null);
  return (
    <>
      <PageHeader title="Categorias" back="/ajustes" action={<Button size="sm" onClick={() => setOpen('nova')}>Nova</Button>} />
      <div className="mb-2 flex gap-2">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn('h-11 rounded-full px-[17px] font-semibold transition-colors', kind === k ? 'bg-ink text-white' : 'bg-muted')}>{label}</button>
        ))}
      </div>
      {kind === 'expense' && <SplitCar />}
      {list.length === 0 && <EmptyState title="Nenhuma categoria" hint="Crie uma se quiser separar melhor. É opcional." />}
      {list.map((c) => {
        const n = uses.get(c.id) ?? 0;
        return <NavRow key={c.id} Icon={categoryIcon(c)} label={c.name} hint={n === 0 ? 'nunca usada' : n === 1 ? '1 lançamento' : `${n} lançamentos`} onClick={() => setOpen(c)} />;
      })}
      <Sheet open={!!open} onClose={close} title={shown === 'nova' ? `Nova categoria de ${kind === 'expense' ? 'saída' : 'entrada'}` : shown?.name ?? ''}>
        {shown === 'nova' ? <CategoryForm key="nova" kind={kind} action="Criar" onDone={close} /> : shown && (
          <>
            <CategoryForm key={shown.id} category={shown} kind={shown.kind} action="Salvar" onDone={close} />
            <ConfirmDialog title={`Excluir ${shown.name}?`} confirmLabel="Excluir" onConfirm={async () => { await deleteCategory(shown.id); close(); }}
              description={uses.get(shown.id) ? 'Ela some das escolhas. Os lançamentos que já têm essa categoria continuam com ela.' : 'Ninguém usa essa categoria.'}
              trigger={<Button variant="ghost" className="mt-2.5 w-full text-bad">Excluir</Button>} />
          </>
        )}
      </Sheet>
    </>
  );
}

const listOf = (names: string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]);

/** Tudo do carro ainda cai em Transporte: um toque cria as categorias e reclassifica o que já veio. */
function SplitCar() {
  const { categories, transactions, walletId, isPeriodLocked, addCategory, reload } = useFinance();
  const { busy, run } = useRun();
  const missing = missingCarCategories(categories);
  const older = useMemo(() => olderCarSpending(categories, transactions, isPeriodLocked), [categories, transactions, isPeriodLocked]);
  const bank = (action: string) => apiFetch('/bank', { method: 'POST', body: JSON.stringify({ walletId, action }) });
  if (missing.length < 2) {
    if (older === 0 && !busy) return null;
    return (
      <div className="mb-3 mt-4 rounded-[22px] bg-muted p-[18px]">
        <h2 className="font-sans text-[17px] font-semibold tracking-normal">Separar os meses antigos</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">Ainda há gastos antigos do carro em Transporte. Eles vão para as categorias que você criou; o que você já escolheu fica como está.</p>
        <Button className="mt-4" disabled={busy} onClick={() => run(async () => { await bank('separate'); await reload(); }, 'Meses antigos separados')}>{busy ? 'Separando…' : 'Separar'}</Button>
      </div>
    );
  }
  const split = async () => {
    for (const name of missing) await addCategory({ name, kind: 'expense' });
    // reler o banco move o que já está no app; sem conexão agora, a próxima leitura faz isso
    try { await bank('import'); await bank('separate'); await reload(); }
    catch (e) { console.warn('[separar carro]', e); }
  };
  return (
    <div className="mb-3 mt-4 rounded-[22px] bg-muted p-[18px]">
      <h2 className="font-sans text-[17px] font-semibold tracking-normal">Separar os gastos do carro</h2>
      <p className="mt-1 text-[15px] text-muted-foreground">Cria {listOf(missing)}. O que o banco reconhece sai de Transporte sozinho; o que você já escolheu fica como está.</p>
      <Button className="mt-4" disabled={busy} onClick={() => run(split, 'Gastos do carro separados')}>{busy ? 'Separando…' : 'Separar'}</Button>
    </div>
  );
}
