// Um lançamento por dentro. Tudo aqui é opcional e já salva ao escolher.
import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { allTheirs, isCancelled, isOnce, otherWho, personOfWho, theirPart, txName, whoOf, whoPatch } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import { NEW_CATEGORY, NEW_PERSON, newCategoryOption, useAccountOption, useCategoryOptions, useOtherOptions, useWhoOptions } from '@/hooks/use-options';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import { dayTitle } from '@/lib/statement';
import { formatBRL } from '@/lib/money';
import type { Transaction } from '@/types';
import { CategoryForm } from '@/components/CategoryForm';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { FixoIcon } from '@/components/FixoIcon';
import { Fact } from '@/components/ListRow';
import { MoneyInput } from '@/components/MoneyInput';
import { PartRow } from '@/components/others/Part';
import { SplitRow } from '@/components/others/Split';
import { NewPerson } from '@/components/others/NewPerson';
import { RowSelect } from '@/components/Picker';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NameRow } from './NameRow';
import { accountTitle, invoiceMonthLabel } from '@/components/bank/names';

export function TxSheet({ tx, onClose }: { tx: Transaction | null; onClose: () => void }) {
  const { transactions } = useFinance();
  const shown = useLast(tx);
  if (!shown) return null;
  const current = transactions.find((t) => t.id === shown.id) ?? shown;
  return (
    <Sheet open={!!tx} onClose={onClose} title={txName(current)}>
      <TxDetail key={shown.id} id={shown.id} fallback={shown} onClose={onClose} />
    </Sheet>
  );
}

function TxDetail({ id, fallback, onClose }: { id: string; fallback: Transaction; onClose: () => void }) {
  const {
    transactions, accounts, recurrences, invoices, today, memberName, isPeriodLocked, invoiceView,
    otherPeople, updateTransaction, deleteTransaction, unmarkRecurrenceOccurrence, linkRecurrenceTx, openFixosFor,
  } = useFinance();
  const { toast } = useToast();
  const t = transactions.find((x) => x.id === id) ?? fallback;
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [naming, setNaming] = useState(false);
  const [creating, setCreating] = useState(false);

  const account = accounts.find((a) => a.id === t.accountId);
  const peer = transactions.find((x) => x.id === t.transferPeerId);
  const peerAccount = accounts.find((a) => a.id === peer?.accountId);
  const fixo = recurrences.find((r) => r.id === t.recurrenceId);
  const invoice = invoices.find((i) => i.id === t.cardInvoiceId);
  const locked = isPeriodLocked(t.refMonth - 1, t.refYear);
  const fromBank = t.source === 'import';
  const move = t.kind === 'transfer';
  // devolução no cartão desfaz um gasto: a categoria é a de gasto, e "quem" é quem gastou
  const income = t.kind === 'income' && account?.kind !== 'card';
  const theirs = theirPart(accounts)(t);
  const person = otherPeople.find((p) => p.id === theirs?.personId);
  const who = [...useWhoOptions(t.kind === 'expense', t.accountId), ...useOtherOptions({ withNew: true, keep: theirs?.personId })];
  const categories = useCategoryOptions(income ? 'income' : 'expense');
  const purchase = t.refundOf ? transactions.find((x) => x.id === t.refundOf) : undefined;
  const fixos = fromBank && !move && !fixo ? openFixosFor(t) : [];

  // o que é todo de outra pessoa não entra nas nossas categorias
  const notOurs = allTheirs(accounts)(t);

  const run = async (fn: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try { await fn(); toast({ title }); return true; }
    catch (err) { toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); return false; }
    finally { setBusy(false); }
  };
  const disabled = busy || locked;
  const setCategory = (id: string) => run(() => updateTransaction(t.id, { categoryId: id || null }), 'Categoria trocada');
  // as outras parcelas da compra vão junto
  const saved = (t.installmentOf ?? 0) > 1 ? 'Guardado, com as outras parcelas' : 'Guardado';
  const giveTo = (personId: string) => updateTransaction(t.id, { otherPersonId: personId === account?.otherPersonId ? null : personId, otherCents: null });
  const pickWho = (v: string) => {
    if (v === NEW_PERSON) { setNaming(true); return; }
    const outside = personOfWho(v);
    // no cartão que outra pessoa usa, "é nosso" precisa ficar dito
    void run(() => (outside ? giveTo(outside) : updateTransaction(t.id, { ...whoPatch(v), otherPersonId: null, otherCents: account?.otherPersonId ? 0 : null })), outside || theirs || account?.otherPersonId ? saved : 'Guardado');
  };

  return (
    <div>
      <div className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(t.amountCents)}</div>
      <p className="mb-2 text-[15px] text-muted-foreground">
        {dayTitle(t.date, today)}, {account ? accountTitle(account, memberName) : ''}{peerAccount ? ` para ${accountTitle(peerAccount, memberName)}` : ''}
      </p>
      {txName(t) !== t.description && <p className="mb-2 break-words text-[14px] text-muted-foreground">No banco: {t.description}</p>}

      {fromBank && <NameRow t={t} disabled={disabled} />}
      {!move && (
        <>
          {!notOurs && <RowSelect grid label="Categoria" value={t.categoryId ?? ''} disabled={disabled} options={[...categories, newCategoryOption]}
            onChange={(v) => { if (v === NEW_CATEGORY) setCreating(true); else void setCategory(v); }} />}
          <Sheet open={creating} onClose={() => setCreating(false)} title="Nova categoria">
            <CategoryForm key={`${creating}`} kind={income ? 'income' : 'expense'} action="Criar e usar" onDone={async (id) => { setCreating(false); await setCategory(id); }} />
          </Sheet>
          <RowSelect label={income ? 'De quem' : 'Quem gastou'} value={person ? otherWho(person.id) : whoOf(accounts)(t)} disabled={disabled} options={who} onChange={pickWho} />
          {person && theirs && <PartRow t={t} person={person} cents={theirs.cents} disabled={disabled} onSave={(cents) => run(() => updateTransaction(t.id, { otherPersonId: person.id, otherCents: cents }), saved)} />}
          {!theirs && !isCancelled(t) && <SplitRow t={t} disabled={disabled} run={(fn) => run(fn, saved)} onSave={(personId, cents) => updateTransaction(t.id, { otherPersonId: personId, otherCents: cents === t.amountCents ? null : cents })} />}
          {notOurs && person && <p className="py-3 text-[14px] text-muted-foreground">É todo de {person.name}: não entra nos seus gastos nem nas categorias.</p>}
          <NewPerson open={naming} since={t.date} onClose={() => setNaming(false)} onCreated={giveTo} />
        </>
      )}
      {purchase && <Fact label="Devolve a compra de" value={formatDayMonthShort(purchase.date)} />}
      {t.refundedCents ? <Fact label={isCancelled(t) ? 'Compra cancelada' : 'Devolvido em parte'} value={formatBRL(t.refundedCents)} /> : null}
      {t.installmentOf && t.installmentOf > 1 ? <Fact label="Parcela" value={`${t.installmentNo} de ${t.installmentOf}`} /> : null}
      {invoice && account && <Fact label="Fatura" value={invoiceMonthLabel(invoiceView(account.id, invoice.refMonth - 1, invoice.refYear))} />}
      {t.status === 'pending' && <Fact label="Situação" value="Ainda não saiu" />}
      {fixo && (
        <div className="flex min-h-[54px] items-center justify-between gap-4 border-b border-border">
          <span className="text-muted-foreground">{isOnce(fixo) ? 'Você já tinha lançado' : 'Conta fixa'}</span>
          <span className="flex items-center gap-3 text-right font-semibold">
            {fixo.description}
            {t.occMonth && t.occYear && !locked && (
              <button type="button" disabled={busy} className="h-11 font-medium text-muted-foreground underline underline-offset-4"
                onClick={async () => { if (await run(() => unmarkRecurrenceOccurrence(fixo.id, t.occMonth! - 1, t.occYear!), isOnce(fixo) ? 'Voltou a esperar o banco' : 'Não é mais esta conta fixa') && !fromBank) onClose(); }}>
                Não é
              </button>
            )}
          </span>
        </div>
      )}

      {fixos.length > 0 && (
        <RowSelect label="Conta fixa" title="Qual delas é esta?" value="" disabled={disabled}
          options={[{ value: '', label: 'Não é conta fixa' }, ...fixos.map(({ occ, month, year }) => ({
            value: `${occ.recurrence.id}|${month}|${year}`, label: isOnce(occ.recurrence) ? occ.recurrence.description : `${occ.recurrence.description} de ${MONTHS_PT[month].toLowerCase()}`,
            hint: `${occ.installmentNo ? `parcela ${occ.installmentNo} de ${occ.installmentsTotal}, ` : ''}${isOnce(occ.recurrence) ? 'você lançou' : 'previsto'} ${formatBRL(occ.estimatedCents)}`, icon: <FixoIcon rec={occ.recurrence} />,
          }))]}
          onChange={(v) => { const [rec, month, year] = v.split('|'); void run(() => linkRecurrenceTx(rec, Number(month), Number(year), t.id), 'Conta fixa resolvida'); }} />
      )}

      {locked && <p className="mt-4 text-[15px] text-muted-foreground">Este mês está fechado. Reabra em Ajustes, Fechar meses.</p>}
      {!fromBank && !locked && (
        <div className="mt-5 grid gap-2.5">
          {editing ? <ManualForm t={t} busy={busy} onSave={async (patch) => { if (await run(() => updateTransaction(t.id, patch), 'Lançamento atualizado')) setEditing(false); }} />
            : !move && <Button variant="secondary" onClick={() => setEditing(true)}>Mudar valor ou data</Button>}
          <ConfirmDialog title={move ? 'Desfazer transferência?' : 'Excluir lançamento?'}
            description={move ? 'O valor volta pra conta de origem.' : 'Não dá pra desfazer.'} confirmLabel={move ? 'Desfazer' : 'Excluir'}
            onConfirm={async () => { await deleteTransaction(t.id); onClose(); }}
            trigger={<Button variant="ghost" className="text-bad">{move ? 'Desfazer transferência' : 'Excluir'}</Button>} />
        </div>
      )}
    </div>
  );
}

/** Só pra lançamento que não veio do banco. */
function ManualForm({ t, busy, onSave }: { t: Transaction; busy: boolean; onSave: (patch: Parameters<ReturnType<typeof useFinance>['updateTransaction']>[1]) => void }) {
  const { spendingAccounts, cards, accounts } = useFinance();
  const [description, setDescription] = useState(t.description);
  const [amountCents, setAmount] = useState(t.amountCents);
  const [dateISO, setDate] = useState(t.date);
  const [accountId, setAccount] = useState(t.accountId);
  const [ref, setRef] = useState(`${t.refYear}-${String(t.refMonth).padStart(2, '0')}`);
  const onCard = accounts.find((a) => a.id === accountId)?.kind === 'card';
  const options = [...spendingAccounts, ...(t.kind === 'expense' ? cards : [])].map(useAccountOption());

  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      const [refYear, refMonth] = ref.split('-').map(Number);
      onSave({ description, amountCents, dateISO, accountId, ...(onCard || !refYear || !refMonth ? {} : { refMonth, refYear }) });
    }}>
      <Field label="Descrição"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor"><MoneyInput valueCents={amountCents} onChangeCents={setAmount} required /></Field>
        <Field label="Data"><Input type="date" value={dateISO} onChange={(e) => setDate(e.target.value)} required /></Field>
      </div>
      <RowSelect label="Conta" value={accountId} options={options} onChange={setAccount} />
      {!onCard && <Field label="Conta em qual mês"><Input type="month" value={ref} onChange={(e) => setRef(e.target.value)} required /></Field>}
      <Button type="submit" disabled={busy || amountCents <= 0}>{busy ? 'Salvando…' : 'Salvar'}</Button>
    </form>
  );
}
