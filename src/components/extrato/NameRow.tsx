// O nome de um lançamento do banco: a pessoa troca, e o do banco continua guardado.
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { givenName, isOnce, txName } from '@/core';
import { useRun } from '@/hooks/use-run';
import { merchantName } from '@/lib/merchant';
import type { Transaction } from '@/types';
import { Field } from '@/components/Field';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function NameRow({ t, disabled }: { t: Transaction; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="flex min-h-[54px] w-full items-center justify-between gap-4 border-b border-border text-left active:bg-muted/70 disabled:opacity-60">
        <span className="shrink-0 text-muted-foreground">Nome</span>
        <span className="flex min-w-0 items-center gap-2 font-semibold"><span className="truncate">{txName(t)}</span><ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" /></span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Mudar o nome">{open && <Form t={t} onDone={() => setOpen(false)} />}</Sheet>
    </>
  );
}

function Form({ t, onDone }: { t: Transaction; onDone: () => void }) {
  const { updateTransaction, recurrences } = useFinance();
  const { busy, run } = useRun();
  const bank = merchantName(t.description);
  const [name, setName] = useState(txName(t));
  const value = name.trim();
  // lançado antes do banco: sem nome guardado voltaria o que a pessoa lançou
  const back = recurrences.some((r) => r.id === t.recurrenceId && isOnce(r)) ? bank : null;
  const parcels = (t.installmentOf ?? 0) > 1;
  const save = async (note: string | null) => {
    if (await run(() => updateTransaction(t.id, { note }), parcels ? 'Nome trocado, com as outras parcelas' : 'Nome trocado')) onDone();
  };
  return (
    <form className="space-y-5 pt-2" onSubmit={(e) => { e.preventDefault(); void save(value === bank ? back : value); }}>
      <Field label="Nome" hint={`No banco: ${t.description}`}>
        <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </Field>
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy || !value || value === txName(t)}>{busy ? 'Salvando…' : 'Salvar'}</Button>
        {givenName(t) && value !== bank && <Button type="button" variant="ghost" disabled={busy} onClick={() => save(back)}>Voltar para {bank}</Button>}
      </div>
    </form>
  );
}
