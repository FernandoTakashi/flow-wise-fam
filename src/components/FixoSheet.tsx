// Uma conta fixa num mês: confirmar que foi paga, dizer que não teve ou desfazer.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance, type OccurrenceView } from '@/contexts/FinanceContext';
import { isOnce, txName } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import { useAccountOption, useAccountTitle, useWhoOptions } from '@/hooks/use-options';
import { formatDayMonthShort, MONTHS_PT, relativeDay } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Recurrence } from '@/types';
import { EndFixo } from './EndFixo';
import { AheadSheet } from './extrato/AheadSheet';
import { MoneyInput } from './MoneyInput';
import { Field } from './Field';
import { FixoIcon } from './FixoIcon';
import { fixoHow } from './fixoText';
import { RowSelect } from './Picker';
import { Sheet, SheetTitle } from './Sheet';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';

const CANDIDATES = 4;

export interface FixoRef { occ: OccurrenceView; month: number; year: number }

export function FixoSheet({ fixo, onClose }: { fixo: FixoRef | null; onClose: () => void }) {
  const shown = useLast(fixo);
  if (!shown) return null;
  const { occ, month, year } = shown;
  if (isOnce(occ.recurrence)) return <AheadSheet item={fixo ? occ.recurrence : null} onClose={onClose} />;
  return (
    <Sheet open={!!fixo} onClose={onClose} title={occ.recurrence.description} header={(
      <header className="px-6 pr-16 pt-7">
        <FixoIcon rec={occ.recurrence} className="mb-4 h-[56px] w-[56px] rounded-[18px]" />
        <SheetTitle className="text-[24px] leading-tight">{occ.recurrence.description}</SheetTitle>
      </header>
    )}>
      <FixoForm key={`${occ.recurrence.id}:${year}-${month}:${occ.status}`} {...shown} onClose={onClose} />
      <div className="mt-6 border-t border-border pt-2.5">
        <Button asChild variant="ghost" className="w-full"><Link to={`/fixos?editar=${occ.recurrence.id}`}>Editar conta fixa</Link></Button>
        <EndFixo rec={occ.recurrence} from={{ month, year }} onDone={onClose} />
      </div>
    </Sheet>
  );
}

/** O valor vem diferente do previsto há alguns meses: um toque atualiza. */
export function FixoSuggestion({ rec, named }: { rec: Recurrence; named?: boolean }) {
  const { amountSuggestion, updateRecurrence } = useFinance();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const s = amountSuggestion(rec);
  if (!s) return null;
  const save = async () => {
    setBusy(true);
    try { await updateRecurrence(rec.id, { amountCents: s.cents }); toast({ title: `Previsto agora ${formatBRL(s.cents)}` }); }
    catch (err) { toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  return (
    <div className={cn('flex items-center gap-[13px]', named ? 'border-b border-border py-[13px]' : 'rounded-[18px] bg-muted p-4')}>
      {named && <FixoIcon rec={rec} />}
      <p className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{named ? rec.description : `Tem vindo ${formatBRL(s.cents)}`}</span>
        <span className="block text-[14px] text-muted-foreground">
          {named ? `Previsto ${formatBRL(rec.amountCents)}, tem vindo ${formatBRL(s.cents)}` : s.months > 1 ? `Pelos últimos ${s.months} meses` : 'Pelo último mês'}
        </span>
      </p>
      <Button size="sm" variant="secondary" className={cn(!named && 'bg-background')} disabled={busy} onClick={save}
        aria-label={`Atualizar o valor previsto de ${rec.description} para ${formatBRL(s.cents)}`}>Atualizar</Button>
    </div>
  );
}

function FixoForm({ occ, month, year, onClose }: FixoRef & { onClose: () => void }) {
  const {
    today, spendingAccounts, members, userId, isPeriodLocked, fixoCandidates,
    markRecurrenceOccurrence, setRecurrenceOccurrenceAmount, unmarkRecurrenceOccurrence, linkRecurrenceTx,
  } = useFinance();
  const accountOption = useAccountOption();
  const accountTitle = useAccountTitle();
  const people = useWhoOptions(false).filter((o) => members.some((m) => m.userId === o.value));
  const { toast } = useToast();
  const { recurrence: rec, onCard } = occ;
  const income = rec.kind === 'income';
  const mes = MONTHS_PT[month].toLowerCase();
  const locked = isPeriodLocked(month, year);

  const [amount, setAmount] = useState(occ.amountCents);
  const [date, setDate] = useState(today);
  const [account, setAccount] = useState((spendingAccounts.find((a) => a.id === rec.accountId) ?? spendingAccounts[0])?.id ?? '');
  const [payer, setPayer] = useState(userId ?? '');
  const [shared, setShared] = useState(rec.shared);
  const [busy, setBusy] = useState(false);
  const candidates = fixoCandidates(occ).slice(0, CANDIDATES);
  const [byHand, setByHand] = useState(candidates.length === 0);

  const run = async (fn: () => Promise<void>, title: string) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); toast({ title }); onClose(); }
    catch (err) { toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  const mark = (cents: number, title: string) => run(() => markRecurrenceOccurrence(
    rec.id, month, year, cents, payer || null, date || undefined, shared, onCard ? undefined : account || undefined,
  ), title);

  const due = formatDayMonthShort(occ.dueDateISO);
  // Pix pra mesma pessoa pode ser outra coisa: quem aponta qual é a conta fixa é a pessoa
  const choose = !locked && candidates.length > 0 && (
    <div>
      <h3 className="font-sans text-[17px] font-semibold tracking-normal">Já está no banco? Toque no lançamento</h3>
      {candidates.map((t) => (
        <button key={t.id} type="button" disabled={busy} onClick={() => run(() => linkRecurrenceTx(rec.id, month, year, t.id), `${rec.description} resolvido`)}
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
  if (occ.status === 'paid') {
    return (
      <div className="space-y-5">
        <p className="text-muted-foreground">
          {occ.amountCents === 0 ? `Não teve em ${mes}.` : `${formatBRL(occ.amountCents)}, ${income ? 'recebido' : onCard ? 'na fatura do cartão' : 'pago'} em ${mes}.`}
        </p>
        {occ.amountCents === 0 && choose}
        <Button variant="secondary" className="w-full" disabled={busy || locked}
          onClick={() => run(() => unmarkRecurrenceOccurrence(rec.id, month, year), 'Voltou a ficar em aberto')}>
          {income ? 'Ainda não recebi' : 'Ainda não paguei'}
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground">
        <span className={cn('block text-[20px] font-bold text-foreground', occ.dueDateISO < today && !onCard && 'text-bad')}>
          {occ.dueDateISO < today ? (income ? 'Era pra entrar' : 'Venceu') : income ? 'Entra' : 'Vence'} {relativeDay(occ.dueDateISO, today)}
        </span>
        Dia {due}, previsto {formatBRL(occ.estimatedCents)}, {fixoHow(occ, accountTitle)}. Quando o banco registrar um pagamento parecido, marca sozinho.
      </p>
      <FixoSuggestion rec={rec} />
      {choose}
      {!byHand && !locked && (
        <div className="grid gap-2.5">
          <Button variant="secondary" disabled={busy} onClick={() => mark(0, `Sem ${rec.description} em ${mes}`)}>Não teve em {mes}</Button>
          <Button variant="ghost" onClick={() => setByHand(true)}>Não está na lista</Button>
        </div>
      )}
      {locked ? <p className="font-semibold">Este mês está fechado. Reabra em Ajustes, Fechar meses.</p> : byHand && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={income ? 'Valor recebido' : 'Valor pago'}><MoneyInput valueCents={amount} onChangeCents={setAmount} /></Field>
            <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <div>
            {!onCard && (
              <RowSelect label={income ? 'Entrou em' : 'Saiu de'} value={account} onChange={setAccount}
                options={spendingAccounts.map((a) => ({ ...accountOption(a), group: undefined }))} />
            )}
            <RowSelect label={income ? 'Quem recebeu' : 'Quem pagou'} value={payer} onChange={setPayer} options={people} />
            {!income && members.length > 1 && (
              <label className="flex min-h-[54px] items-center justify-between border-b border-border">
                <span className="text-muted-foreground">Gasto dos dois</span>
                <Switch checked={shared} onCheckedChange={setShared} />
              </label>
            )}
          </div>
          <div className="grid gap-2.5">
            <Button disabled={busy || amount <= 0} onClick={() => mark(amount, income ? 'Recebimento confirmado' : onCard ? 'Lançado no cartão' : 'Pagamento confirmado')}>
              {busy ? 'Salvando…' : income ? 'Já recebi' : onCard ? 'Lançar no cartão' : 'Já paguei'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => mark(0, `Sem ${rec.description} em ${mes}`)}>Não teve em {mes}</Button>
            {!onCard && rec.variableAmount && amount > 0 && amount !== occ.amountCents && (
              <Button variant="ghost" disabled={busy}
                onClick={() => run(() => setRecurrenceOccurrenceAmount(rec.id, month, year, amount), 'Valor do mês guardado')}>
                Só guardar o valor, pago depois
              </Button>
            )}
            {occ.status === 'pending' && (
              <Button variant="ghost" disabled={busy} onClick={() => run(() => unmarkRecurrenceOccurrence(rec.id, month, year), 'Voltou ao valor previsto')}>
                Voltar ao valor previsto
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
