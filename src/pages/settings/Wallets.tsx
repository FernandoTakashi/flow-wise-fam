// Uma carteira junta as contas de quem divide a casa. A maioria das pessoas só tem uma.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { PageHeader } from '@/components/PageHeader';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRun } from '@/hooks/use-run';
import { cn } from '@/lib/utils';

export function Wallets() {
  const { wallets, walletId, wallet, role, setWallet, createWallet, renameWallet, deleteWallet } = useFinance();
  const [form, setForm] = useState<'nova' | 'nome' | null>(null);
  const owner = role === 'owner';
  return (
    <>
      <PageHeader title="Carteiras" back="/ajustes" action={<Button size="sm" onClick={() => setForm('nova')}>Nova</Button>} />
      <div role="radiogroup" aria-label="Carteira em uso">
        {wallets.map((w) => {
          const on = w.id === walletId;
          return (
            <button key={w.id} type="button" role="radio" aria-checked={on} onClick={() => setWallet(w.id)}
              className="flex min-h-[62px] w-full items-center justify-between gap-4 border-b border-border text-left active:bg-muted/70">
              <span className="min-w-0"><span className="block truncate font-semibold">{w.name}</span>{on && <span className="block text-[14px] text-muted-foreground">em uso</span>}</span>
              <span aria-hidden="true" className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', on ? 'bg-ink text-white' : 'border-2 border-border')}>{on && <Check className="h-4 w-4" strokeWidth={3} />}</span>
            </button>
          );
        })}
      </div>
      {owner ? (
        <div className="mt-6 grid gap-2.5">
          <Button variant="secondary" onClick={() => setForm('nome')}>Mudar o nome de {wallet?.name}</Button>
          {wallets.length > 1 && walletId && (
            <ConfirmDialog title={`Excluir ${wallet?.name}?`} confirmLabel="Excluir carteira" onConfirm={() => deleteWallet(walletId)}
              description="Apaga todos os lançamentos, contas e categorias desta carteira. Não dá pra desfazer."
              trigger={<Button variant="ghost" className="text-bad">Excluir {wallet?.name}</Button>} />
          )}
        </div>
      ) : <p className="mt-4 text-[15px] text-muted-foreground">Só quem criou a carteira pode mudar o nome ou excluir.</p>}
      <Sheet open={!!form} onClose={() => setForm(null)} title={form === 'nova' ? 'Nova carteira' : 'Nome da carteira'}>
        {form && <NameForm key={form} initial={form === 'nome' ? wallet?.name ?? '' : ''} action={form === 'nova' ? 'Criar' : 'Salvar'} done={form === 'nova' ? 'Carteira criada' : 'Nome salvo'}
          save={async (name) => { if (form === 'nova') await createWallet(name); else if (walletId) await renameWallet(walletId, name); }} onDone={() => setForm(null)} />}
      </Sheet>
    </>
  );
}

/** Um nome só, e salvar. */
export function NameForm({ initial, action, done, placeholder, save, onDone }: {
  initial: string; action: string; done: string; placeholder?: string; save: (name: string) => Promise<void>; onDone: () => void;
}) {
  const { busy, run } = useRun();
  const [name, setName] = useState(initial);
  const value = name.trim();
  return (
    <form className="space-y-4 pt-2" onSubmit={async (e) => { e.preventDefault(); if (value && await run(() => save(value), done)) onDone(); }}>
      <Field label="Nome"><Input value={name} placeholder={placeholder} onChange={(e) => setName(e.target.value)} /></Field>
      <Button type="submit" className="w-full" disabled={busy || !value || value === initial}>{busy ? 'Salvando…' : action}</Button>
    </form>
  );
}
