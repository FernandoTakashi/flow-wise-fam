// Um Pix que junta dinheiro nosso e de outra pessoa: quanto é dela.
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { OtherPerson, Transaction } from '@/types';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { EarlierPicker } from './Earlier';

interface Props { t: Transaction; person: OtherPerson; cents: number; disabled?: boolean; /** null = o valor inteiro */ onSave: (cents: number | null) => Promise<boolean> }

export function PartRow(p: Props) {
  const { othersBalances } = useFinance();
  const [open, setOpen] = useState(false);
  const [counting, setCounting] = useState(false);
  const { t, person, cents, disabled } = p;
  // débito ou Pix de antes do começo da conta com a pessoa
  const early = t.date < person.since ? othersBalances().find((b) => b.person.id === person.id && b.before.some((e) => e.key === t.id)) : undefined;
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog"
        className="flex min-h-[54px] w-full items-center justify-between gap-4 border-b border-border text-left active:bg-muted/70 disabled:opacity-60">
        <span className="min-w-0 truncate text-muted-foreground">Parte de {person.name}</span>
        <span className="flex shrink-0 items-center gap-2 font-semibold">{cents === t.amountCents ? 'Tudo' : formatBRL(cents)}<ChevronRight aria-hidden="true" className="h-5 w-5 text-muted-foreground" /></span>
      </button>
      {early && (
        <div className="border-b border-border py-3">
          <p className="text-[14px] text-muted-foreground">Ainda não está no saldo com {person.name}, que começou a contar em {formatDayMonthShort(person.since)}.</p>
          <button type="button" disabled={disabled} onClick={() => setCounting(true)} className="-mb-2 block min-h-[44px] font-semibold underline underline-offset-4">Contar no saldo</button>
        </div>
      )}
      <Sheet open={counting} onClose={() => setCounting(false)} title={`Antes de ${formatDayMonthShort(person.since)}`}>
        {counting && early && <EarlierPicker b={early} picked={[t.id]} onDone={() => setCounting(false)} />}
      </Sheet>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Quanto é de ${person.name}?`}>{open && <Form {...p} onDone={() => setOpen(false)} />}</Sheet>
    </>
  );
}

function Form({ t, person, cents, onSave, onDone }: Props & { onDone: () => void }) {
  const { othersBalances } = useFinance();
  const [value, setValue] = useState(cents);
  const [busy, setBusy] = useState(false);
  // o que a pessoa devia antes deste Pix
  const balance = othersBalances().find((b) => b.person.id === person.id);
  const without = (balance?.cents ?? 0) - (balance?.entries.find((e) => e.key === t.id)?.cents ?? 0);
  const owed = t.kind === 'income' ? -without : 0;
  const ours = t.amountCents - value;

  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const ok = await onSave(value === t.amountCents ? null : value); setBusy(false);
      if (ok) onDone();
    }}>
      <Field label={`Parte de ${person.name}`} hint={ours > 0 ? `O resto, ${formatBRL(ours)}, é seu.` : ours < 0 ? `Passa do valor do lançamento, ${formatBRL(t.amountCents)}.` : 'Nada disto conta como seu.'}>
        <MoneyInput valueCents={value} onChangeCents={setValue} />
      </Field>
      {owed > 0 && owed < t.amountCents && value !== owed && (
        <button type="button" onClick={() => setValue(owed)} className="-mt-3 block min-h-[44px] text-left font-semibold underline underline-offset-4">Usar {formatBRL(owed)}, o que {person.name} devia</button>
      )}
      <Button type="submit" className="w-full" disabled={busy || value <= 0 || ours < 0}>{busy ? 'Salvando…' : 'Guardar'}</Button>
    </form>
  );
}
