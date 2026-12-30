// Uma conta fixa num mês: confirmar que foi paga, dizer que não teve ou desfazer.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance, type OccurrenceView } from '@/contexts/FinanceContext';
import { useLast } from '@/hooks/use-last';
import { useToast } from '@/hooks/use-toast';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { MoneyInput } from './MoneyInput';
import { Field, RowSelect } from './Field';
import { Sheet } from './Sheet';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Switch } from './ui/switch';

export interface FixoRef { occ: OccurrenceView; month: number; year: number }

export function FixoSheet({ fixo, onClose }: { fixo: FixoRef | null; onClose: () => void }) {
  const shown = useLast(fixo);
  if (!shown) return null;
  const { occ, month, year } = shown;
  return (
    <Sheet open={!!fixo} onClose={onClose} title={occ.recurrence.description}>
      <FixoForm key={`${occ.recurrence.id}:${year}-${month}:${occ.status}`} {...shown} onClose={onClose} />
      <Button asChild variant="ghost" className="mt-2.5 w-full"><Link to={`/fixos?editar=${occ.recurrence.id}`}>Editar conta fixa</Link></Button>
    </Sheet>
  );
}

function FixoForm({ occ, month, year, onClose }: FixoRef & { onClose: () => void }) {
  const {
    today, spendingAccounts, members, userId, isPeriodLocked, accountName,
    markRecurrenceOccurrence, setRecurrenceOccurrenceAmount, unmarkRecurrenceOccurrence,
  } = useFinance();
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
  if (occ.status === 'paid') {
    return (
      <div className="space-y-5">
        <p className="text-muted-foreground">
          {occ.amountCents === 0 ? `Não teve em ${mes}.` : `${formatBRL(occ.amountCents)}, ${income ? 'recebido' : onCard ? 'na fatura do cartão' : 'pago'} em ${mes}.`}
        </p>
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
        {occ.dueDateISO < today ? (income ? 'Era pra entrar' : 'Venceu') : income ? 'Entra' : 'Vence'} {due}, previsto {formatBRL(occ.estimatedCents)}
        {rec.accountId ? ` em ${accountName(rec.accountId)}` : ''}. Quando o banco registrar, marca sozinho.
      </p>
      {locked ? <p className="font-semibold">Este mês está fechado. Reabra em Ajustes, Períodos.</p> : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={income ? 'Valor recebido' : 'Valor pago'}><MoneyInput valueCents={amount} onChangeCents={setAmount} /></Field>
            <Field label="Data"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          </div>
          <div>
            {!onCard && (
              <RowSelect label={income ? 'Entrou em' : 'Saiu de'} value={account} onChange={setAccount}
                options={spendingAccounts.map((a) => ({ value: a.id, label: a.name }))} />
            )}
            <RowSelect label={income ? 'Quem recebeu' : 'Quem pagou'} value={payer} onChange={setPayer}
              options={members.map((m) => ({ value: m.userId, label: m.profile?.name?.split(' ')[0] ?? 'Sem nome' }))} />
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
