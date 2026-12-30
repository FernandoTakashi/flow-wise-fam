// Compra ou Pix nosso em que só uma parte é de outra pessoa.
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { personOfWho } from '@/core';
import { NEW_PERSON, useOtherOptions } from '@/hooks/use-options';
import { formatBRL } from '@/lib/money';
import type { Transaction } from '@/types';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { RowSelect } from '@/components/Picker';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Props { t: Transaction; disabled?: boolean; onSave: (personId: string, cents: number) => Promise<unknown>; run: (fn: () => Promise<unknown>) => Promise<boolean> }

export function SplitRow(p: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" disabled={p.disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="flex min-h-[54px] w-full items-center justify-between gap-4 border-b border-border text-left active:bg-muted/70 disabled:opacity-60">
        <span className="text-muted-foreground">Uma parte é de outra pessoa</span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Dividir com quem?">{open && <Form {...p} onDone={() => setOpen(false)} />}</Sheet>
    </>
  );
}

function Form({ t, onSave, run, onDone }: Props & { onDone: () => void }) {
  const { addOtherPerson, otherPeople } = useFinance();
  const options = useOtherOptions({ withNew: true });
  const [who, setWho] = useState(options.length <= 2 ? options[0].value : '');
  const [name, setName] = useState('');
  const [cents, setCents] = useState(0);
  const [busy, setBusy] = useState(false);
  const isNew = who === NEW_PERSON;
  const label = isNew ? name.trim() || 'outra pessoa' : options.find((o) => o.value === who)?.label ?? 'outra pessoa';
  const parcels = (t.installmentOf ?? 0) > 1;
  const ours = t.amountCents - cents;
  const half = Math.round(t.amountCents / 2);

  const save = async () => {
    const wanted = name.trim();
    const known = otherPeople.find((p) => !p.archived && p.name.toLowerCase() === wanted.toLowerCase());
    const id = isNew ? known?.id ?? await addOtherPerson({ name: wanted, since: t.date }) : personOfWho(who)!;
    await onSave(id, cents);
  };
  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => { e.preventDefault(); setBusy(true); const ok = await run(save); setBusy(false); if (ok) onDone(); }}>
      <RowSelect label="Quem" title="De quem é a outra parte?" value={who} options={options} onChange={setWho} />
      {isNew && <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>}
      <Field label={`Parte de ${label}`} hint={ours < 0 ? `Passa do valor, ${formatBRL(t.amountCents)}.` : `${parcels ? 'Vale para cada parcela. ' : ''}O resto, ${formatBRL(ours)}, é seu.`}>
        <MoneyInput valueCents={cents} onChangeCents={setCents} />
      </Field>
      {cents !== half && <button type="button" onClick={() => setCents(half)} className="-mt-3 block min-h-[44px] text-left font-semibold underline underline-offset-4">Metade, {formatBRL(half)}</button>}
      <Button type="submit" className="w-full" disabled={busy || !who || (isNew && !name.trim()) || cents <= 0 || ours < 0}>{busy ? 'Salvando…' : 'Guardar'}</Button>
    </form>
  );
}
