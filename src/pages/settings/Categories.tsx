import { useMemo, useState } from 'react';
import { Tag } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { NavRow } from '@/components/ListRow';
import { EmptyState, PageHeader } from '@/components/PageHeader';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { useLast } from '@/hooks/use-last';
import { iconFor } from '@/lib/icons';
import { cn } from '@/lib/utils';
import type { Category, CategoryKind } from '@/types';
import { NameForm } from './Wallets';

const KINDS: [CategoryKind, string][] = [['expense', 'Saídas'], ['income', 'Entradas']];

export function Categories() {
  const { activeCategories, transactions, addCategory, updateCategory, deleteCategory } = useFinance();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [open, setOpen] = useState<Category | 'nova' | null>(null);
  const shown = useLast(open);
  const uses = useMemo(() => {
    const n = new Map<string, number>();
    for (const t of transactions) if (t.categoryId) n.set(t.categoryId, (n.get(t.categoryId) ?? 0) + 1);
    return n;
  }, [transactions]);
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
      {list.length === 0 && <EmptyState title="Nenhuma categoria" hint="Crie uma se quiser separar melhor. É opcional." />}
      {list.map((c) => {
        const n = uses.get(c.id) ?? 0;
        return <NavRow key={c.id} Icon={iconFor(c.name)?.Icon ?? Tag} label={c.name} hint={n === 0 ? 'nunca usada' : n === 1 ? '1 lançamento' : `${n} lançamentos`} onClick={() => setOpen(c)} />;
      })}
      <Sheet open={!!open} onClose={close} title={shown === 'nova' ? `Nova categoria de ${kind === 'expense' ? 'saída' : 'entrada'}` : shown?.name ?? ''}>
        {shown === 'nova' ? <NameForm key="nova" initial="" action="Criar" done="Categoria criada" save={async (name) => { await addCategory({ name, kind }); }} onDone={close} /> : shown && (
          <>
            <NameForm key={shown.id} initial={shown.name} action="Salvar" done="Nome salvo" save={(name) => updateCategory(shown.id, { name })} onDone={close} />
            <ConfirmDialog title={`Excluir ${shown.name}?`} confirmLabel="Excluir" onConfirm={async () => { await deleteCategory(shown.id); close(); }}
              description={uses.get(shown.id) ? 'Ela some das escolhas. Os lançamentos que já têm essa categoria continuam com ela.' : 'Ninguém usa essa categoria.'}
              trigger={<Button variant="ghost" className="mt-2.5 w-full text-bad">Excluir</Button>} />
          </>
        )}
      </Sheet>
    </>
  );
}
