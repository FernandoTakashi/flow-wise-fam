// Dizer o nome de alguém de fora na hora de marcar um cartão ou um lançamento.
import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { Field } from '@/components/Field';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRun } from '@/hooks/use-run';

export function NewPerson({ open, since, onClose, onCreated, done = 'Guardado' }: {
  open: boolean; /** a conta com a pessoa começa neste dia */ since: string; onClose: () => void;
  /** marca o que a pessoa estava marcando */
  onCreated: (id: string) => Promise<unknown>; done?: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="De quem é?">
      {open && <Form since={since} onClose={onClose} onCreated={onCreated} done={done} />}
    </Sheet>
  );
}

function Form({ since, onClose, onCreated, done }: { since: string; onClose: () => void; onCreated: (id: string) => Promise<unknown>; done: string }) {
  const { addOtherPerson, otherPeople } = useFinance();
  const { busy, run } = useRun();
  const [name, setName] = useState('');
  const save = async () => {
    const wanted = name.trim();
    const known = otherPeople.find((p) => !p.archived && p.name.toLowerCase() === wanted.toLowerCase());
    await onCreated(known?.id ?? await addOtherPerson({ name: wanted, since }));
  };
  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await run(save, done)) onClose(); }}>
      <p className="text-muted-foreground">O que for dessa pessoa sai da sua renda e dos seus gastos, e o app mostra quanto você guarda para ela ou quanto ela te deve.</p>
      <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <Button type="submit" className="w-full" disabled={busy || !name.trim()}>{busy ? 'Salvando…' : 'Guardar'}</Button>
    </form>
  );
}
