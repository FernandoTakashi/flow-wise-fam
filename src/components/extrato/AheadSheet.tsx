// Um gasto que a pessoa já sabe que vai acontecer. Entra nas previsões e, quando o banco
// registrar, vira o lançamento do banco.
import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { txName } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useAccountOption, useAccountTitle, useCategoryOptions } from '@/hooks/use-options';
import { useRun } from '@/hooks/use-run';
import { useToast } from '@/hooks/use-toast';
import { formatDayMonthShort, isoParts } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import type { Recurrence } from '@/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { RowSelect } from '@/components/Picker';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const CANDIDATES = 4;

/** `item`: o gasto lançado, 'novo' pra lançar um, null = fechado. */
export function AheadSheet({ item, accountId, onClose }: { item: Recurrence | 'novo' | null; accountId?: string; onClose: () => void }) {
  const shown = useLast(item);
  const rec = shown === 'novo' ? null : shown;
  return (
    <Sheet open={!!item} onClose={onClose} title={rec ? rec.description : 'Lançar antes do banco'}>
      {shown && <Form key={rec?.id ?? 'novo'} rec={rec} accountId={accountId} onClose={onClose} />}
    </Sheet>
  );
}

function Form({ rec, accountId, onClose }: { rec: Recurrence | null; accountId?: string; onClose: () => void }) {
  const { today, spendingAccounts, cards, addRecurrence, updateRecurrence, deleteRecurrence } = useFinance();
  const { toast } = useToast();
  const { busy, run } = useRun();
  const accountOption = useAccountOption();
  const categories = useCategoryOptions('expense');
  const [name, setName] = useState(rec?.description ?? '');
  const [amountCents, setAmount] = useState(rec?.amountCents ?? 0);
  const [date, setDate] = useState(rec?.startDate ?? today);
  const [account, setAccount] = useState(rec?.accountId ?? accountId ?? '');
  const [category, setCategory] = useState(rec?.categoryId ?? '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) { toast({ title: 'Escolha de onde vai sair', variant: 'destructive' }); return; }
    const row = {
      description: name.trim(), amountCents, accountId: account, categoryId: category || null,
      day: isoParts(date).d, startDate: date, endDate: date,
    };
    const ok = await run(() => (rec ? updateRecurrence(rec.id, row) : addRecurrence({ ...row, kind: 'expense' })), rec ? 'Guardado' : 'Lançado. O banco completa depois');
    if (ok) onClose();
  };

  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">Já conta no que você pode gastar. Quando o banco registrar o mesmo valor, este lançamento vira o dele, sem duplicar.</p>
      {rec && <Candidates rec={rec} onDone={onClose} />}
      <form className="space-y-5" onSubmit={save}>
        <Field label="Nome"><Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Presente da Ana, dentista" autoComplete="off" required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valor"><MoneyInput valueCents={amountCents} onChangeCents={setAmount} required /></Field>
          <Field label="Dia"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
        </div>
        <div>
          <RowSelect label="Sai de" value={account} onChange={setAccount} options={[...spendingAccounts, ...cards].map(accountOption)} />
          <RowSelect grid label="Categoria" value={category} onChange={setCategory} options={categories} />
        </div>
        <p className="text-[14px] text-muted-foreground">Compra parcelada: ponha o valor total. As parcelas aparecem quando o banco registrar.</p>
        <Button type="submit" className="w-full" disabled={busy || !name.trim() || amountCents <= 0 || !date}>{busy ? 'Salvando…' : rec ? 'Salvar' : 'Lançar'}</Button>
      </form>
      {rec && (
        <ConfirmDialog title={`Tirar ${rec.description}?`} description="Ele sai das previsões. Nada muda no banco." confirmLabel="Tirar"
          onConfirm={async () => { await deleteRecurrence(rec.id); onClose(); }}
          trigger={<Button variant="ghost" className="w-full text-bad">Não vai mais acontecer</Button>} />
      )}
    </div>
  );
}

/** O banco registrou com outro valor ou em outro dia: a pessoa aponta qual é. */
function Candidates({ rec, onDone }: { rec: Recurrence; onDone: () => void }) {
  const { recurrenceOccurrences, fixoCandidates, linkRecurrenceTx } = useFinance();
  const accountTitle = useAccountTitle();
  const { busy, run } = useRun();
  const { y, m } = isoParts(rec.startDate);
  const occ = recurrenceOccurrences(m, y).find((o) => o.recurrence.id === rec.id);
  const list = occ ? fixoCandidates(occ).slice(0, CANDIDATES) : [];
  if (list.length === 0) return null;
  return (
    <div>
      <h3 className="font-sans text-[17px] font-semibold tracking-normal">Já está no banco? Toque no lançamento</h3>
      {list.map((t) => (
        <button key={t.id} type="button" disabled={busy} onClick={async () => { if (await run(() => linkRecurrenceTx(rec.id, m, y, t.id), `${rec.description} resolvido`)) onDone(); }}
          className="flex min-h-[62px] w-full items-center justify-between gap-4 border-b border-border py-2.5 text-left active:bg-muted/70 disabled:opacity-60">
          <span className="min-w-0">
            <span className="block truncate font-semibold">{txName(t)}</span>
            <span className="block truncate text-[14px] text-muted-foreground">{formatDayMonthShort(t.date)}, {accountTitle(t.accountId)}</span>
          </span>
          <span className="shrink-0 font-semibold">{formatBRL(t.amountCents)}</span>
        </button>
      ))}
    </div>
  );
}
