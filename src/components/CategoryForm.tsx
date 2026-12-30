// Criar ou mudar uma categoria: o nome e, se a pessoa quiser, o desenho.
import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { categoryIcon } from '@/hooks/use-category-icon';
import { useRun } from '@/hooks/use-run';
import { chosenIcon, ICONS } from '@/lib/icons';
import type { Category, CategoryKind } from '@/types';
import { Field } from './Field';
import { RowSelect } from './Picker';
import { Button } from './ui/button';
import { Input } from './ui/input';

export function CategoryForm({ category, kind, action, onDone, onCancel }: {
  /** sem ela, cria uma nova */
  category?: Category; kind: CategoryKind; action: string;
  onDone: (id: string) => void | Promise<unknown>; onCancel?: () => void;
}) {
  const { addCategory, updateCategory } = useFinance();
  const { busy, run } = useRun();
  const before = chosenIcon(category?.icon);
  const [name, setName] = useState(category?.name ?? '');
  const [icon, setIcon] = useState(before);
  const value = name.trim();
  const Auto = categoryIcon({ name });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    let id = category?.id ?? '';
    const ok = await run(async () => {
      if (category) await updateCategory(category.id, { name: value, ...(icon !== before ? { icon: icon || null } : {}) });
      else id = await addCategory({ name: value, kind, icon: icon || undefined });
    }, category ? 'Categoria salva' : 'Categoria criada');
    if (ok) await onDone(id);
  };

  return (
    <form className="space-y-4 pt-2" onSubmit={save}>
      <Field label="Nome"><Input value={name} placeholder="Beleza, Pets, Família…" onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <RowSelect grid label="Ícone" value={icon} onChange={setIcon}
        options={[{ value: '', label: 'Pelo nome', icon: <Auto className="h-6 w-6" /> }, ...ICONS.map(({ key, label, Icon }) => ({ value: key, label, icon: <Icon className="h-6 w-6" /> }))]} />
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy || !value || (value === category?.name && icon === before)}>{busy ? 'Salvando…' : action}</Button>
        {onCancel && <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Voltar</Button>}
      </div>
    </form>
  );
}
