// A conta com cada pessoa de fora: quanto se guarda dela ou quanto ela deve, e de onde vem.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, otherWho, txName, type OtherBalance, type OtherEntry } from '@/core';
import { useLast } from '@/hooks/use-last';
import { useRun } from '@/hooks/use-run';
import { useToast } from '@/hooks/use-toast';
import { chargeMessage } from '@/lib/chargeMessage';
import { formatDayMonthShort, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { invoiceWhen } from '@/components/bank/names';
import { EarlierPicker } from './Earlier';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { MoneyInput } from '@/components/MoneyInput';
import { RowSelect } from '@/components/Picker';
import { H2, Row } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const PREVIEW = 6;

type Side = 'none' | 'kept' | 'owed';
const SIDES = [
  { value: 'none', label: 'Zerado' },
  { value: 'kept', label: 'Eu já guardava' },
  { value: 'owed', label: 'Já me devia' },
];

const status = (cents: number): string => (cents > 0 ? 'você guarda' : cents < 0 ? 'te deve' : 'tudo certo');

export function PeopleRows() {
  const { othersBalances, accounts } = useFinance();
  const list = useMemo(() => othersBalances(), [othersBalances]);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = list.find((b) => b.person.id === openId) ?? null;
  const cardNames = (b: OtherBalance) => b.cardIds.flatMap((id) => accounts.find((a) => a.id === id) ?? []).map(accountLabel).join(' e ');

  return (
    <>
      {list.map((b) => (
        <Row key={b.person.id} name={b.person.name} sub={`${status(b.cents)}${b.cardIds.length > 0 ? `, usa o ${cardNames(b)}` : ''}`}
          value={b.cents === 0 ? undefined : formatBRL(Math.abs(b.cents))} onClick={() => setOpenId(b.person.id)} />
      ))}
      <PersonSheet balance={open} onClose={() => setOpenId(null)} />
    </>
  );
}

/** Na tela Agora: só existe quando há alguém. */
export function OthersSection() {
  const { otherPeople } = useFinance();
  if (!otherPeople.some((p) => !p.archived)) return null;
  return <section><H2>Dinheiro dos outros</H2><PeopleRows /></section>;
}

export function PersonSheet({ balance, onClose }: { balance: OtherBalance | null; onClose: () => void }) {
  const shown = useLast(balance);
  return (
    <Sheet open={!!balance} onClose={onClose} title={shown?.person.name ?? ''}>
      {shown && <Detail key={shown.person.id} b={shown} onClose={onClose} />}
    </Sheet>
  );
}

function Detail({ b, onClose }: { b: OtherBalance; onClose: () => void }) {
  const { accounts, removeOtherPerson, owedUntil } = useFinance();
  const owed = useMemo(() => owedUntil(), [owedUntil]);
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [charging, setCharging] = useState(false);
  const { person, cents, entries } = b;
  const split = owed.people.find((p) => p.person.id === person.id);

  const lineOf = (e: OtherEntry): { name: string; sub: string } => {
    if (e.kind === 'opening') return { name: 'Saldo no começo', sub: `${e.cents > 0 ? 'já guardado' : 'já devia'} em ${formatDayMonthShort(e.dateISO)}` };
    if (e.view) {
      const card = accounts.find((a) => a.id === e.id);
      return { name: `Fatura de ${MONTHS_PT[e.view.refMonth - 1].toLowerCase()}`, sub: `${card ? `${accountLabel(card)}, ` : ''}${e.view.phase === 'open' ? 'ainda aberta, ' : ''}${invoiceWhen(e.view)}` };
    }
    const t = e.tx!;
    const part = t.otherCents != null && t.otherCents < t.amountCents;
    const card = accounts.find((a) => a.id === t.accountId && a.kind === 'card');
    const parcel = (t.installmentOf ?? 0) > 1 ? `, ${t.installmentNo} de ${t.installmentOf}` : '';
    return { name: txName(t), sub: `${formatDayMonthShort(t.date)}${parcel}${card ? `, no ${accountLabel(card)}` : ''}${part ? `, parte de ${formatBRL(t.amountCents)}` : ''}` };
  };

  if (editing) return <EditPerson b={b} onDone={() => setEditing(false)} />;
  if (charging) return <Charge b={b} onDone={() => setCharging(false)} />;
  return (
    <div>
      <div className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(Math.abs(cents))}</div>
      <p className="text-[15px] text-muted-foreground">
        {cents > 0 ? 'É o que você guarda para essa pessoa. Já não entra no seu livre.'
          : cents < 0 ? 'É o que essa pessoa te deve. Só conta como seu quando o dinheiro chegar.'
            : 'Ninguém deve nada.'} Contando desde {formatDayMonthShort(person.since)}.
      </p>
      {split && split.cents > 0 && split.laterCents > 0 && (
        <dl className="mt-4 rounded-[14px] bg-muted px-4 text-[15px]">
          {[
            { key: 'soon', name: `Até ${formatDayMonthShort(owed.untilISO)}`, sub: 'O que já saiu da sua conta ou sai até lá', value: split.cents },
            { key: 'later', name: 'Depois', sub: 'Compras em faturas que vencem mais pra frente', value: split.laterCents },
          ].map((x) => (
            <div key={x.key} className="flex justify-between gap-4 border-b border-border py-3 last:border-b-0">
              <dt className="min-w-0"><span className="block font-semibold">{x.name}</span><span className="block text-[14px] text-muted-foreground">{x.sub}</span></dt>
              <dd className="shrink-0 font-semibold">{formatBRL(x.value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {cents < 0 && <Button className="mt-4 w-full" onClick={() => setCharging(true)}>Montar cobrança</Button>}
      <ul className="mt-3">
        {(all ? entries : entries.slice(0, PREVIEW)).map((e) => {
          const { name, sub } = lineOf(e);
          return (
            <li key={e.key} className="flex justify-between gap-4 border-b border-border py-3">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{name}</span>
                <span className="block text-[14px] text-muted-foreground">{sub}</span>
              </span>
              <span className={cn('shrink-0 font-semibold', e.cents > 0 && 'text-good')}>{e.cents > 0 ? '+ ' : '− '}{formatBRL(Math.abs(e.cents))}</span>
            </li>
          );
        })}
      </ul>
      {entries.length === 0 && (
        <p className="mt-3 text-muted-foreground">Quando chegar um Pix dessa pessoa, abra no Extrato e escolha o nome dela em De quem.</p>
      )}
      {entries.length > PREVIEW && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>{all ? 'Ver menos' : `Ver os ${entries.length} movimentos`}</Button>
      )}
      {b.before.length > 0 && (
        <section>
          <H2>Antes de {formatDayMonthShort(person.since)}</H2>
          <EarlierPicker b={b} />
        </section>
      )}
      <div className="mt-6 grid gap-2.5">
        <Button asChild variant="secondary"><Link to={`/extrato?quem=${encodeURIComponent(otherWho(person.id))}`}>Ver no extrato</Link></Button>
        <Button variant="secondary" onClick={() => setEditing(true)}>Mudar nome ou saldo do começo</Button>
        <ConfirmDialog title={`Encerrar a conta com ${person.name}?`} confirmLabel="Encerrar"
          description={`${cents !== 0 ? `Ainda há ${formatBRL(Math.abs(cents))} em aberto. ` : ''}O nome sai das telas. O que já foi marcado continua fora dos seus gastos.`}
          onConfirm={async () => { await removeOtherPerson(person.id); onClose(); }}
          trigger={<Button variant="ghost" className="text-bad">Encerrar a conta</Button>} />
      </div>
    </div>
  );
}

/** O texto fica aberto pra mudar; quem manda é a pessoa, pelo aplicativo que quiser. */
function Charge({ b, onDone }: { b: OtherBalance; onDone: () => void }) {
  const { today } = useFinance();
  const { toast } = useToast();
  const [text, setText] = useState(() => chargeMessage(b, today));
  const canShare = typeof navigator.share === 'function';
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast({ title: 'Mensagem copiada' }); }
    catch { toast({ title: 'Não deu para copiar', description: 'Selecione o texto e copie à mão.', variant: 'destructive' }); }
  };
  // fechar a janela de compartilhar também cai aqui, e não é erro
  const share = () => navigator.share({ text }).catch((e: Error) => { if (e.name !== 'AbortError') void copy(); });
  return (
    <div className="pt-2">
      <Field label="Mensagem" hint="O que essa pessoa já mandou quita primeiro o mais antigo. Mude o que quiser antes de enviar.">
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(16, text.split('\n').length + 2)}
          className="block w-full resize-none rounded-[14px] border-0 bg-muted px-4 py-3 text-[16px] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink" />
      </Field>
      <div className="mt-5 grid gap-2.5">
        {canShare && <Button onClick={share} disabled={!text.trim()}>Enviar por…</Button>}
        <Button variant={canShare ? 'secondary' : 'default'} onClick={copy} disabled={!text.trim()}>Copiar mensagem</Button>
        <Button variant="ghost" onClick={onDone}>Voltar</Button>
      </div>
    </div>
  );
}

function EditPerson({ b, onDone }: { b: OtherBalance; onDone: () => void }) {
  const { updateOtherPerson, today } = useFinance();
  const { busy, run } = useRun();
  const [name, setName] = useState(b.person.name);
  const [since, setSince] = useState(b.person.since);
  const [side, setSide] = useState<Side>(b.person.openingCents === 0 ? 'none' : b.person.openingCents > 0 ? 'kept' : 'owed');
  const [opening, setOpening] = useState(Math.abs(b.person.openingCents));
  const openingCents = side === 'none' ? 0 : side === 'kept' ? opening : -opening;
  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => updateOtherPerson(b.person.id, { name: name.trim(), since, openingCents }), 'Guardado')) onDone(); }}>
      <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></Field>
      <Field label="Contar desde" hint="Entram as faturas que vencem e os Pix feitos deste dia em diante.">
        <Input type="date" value={since} max={today} onChange={(e) => setSince(e.target.value)} required />
      </Field>
      <div>
        <RowSelect label="Saldo no começo" value={side} onChange={(v) => setSide(v as Side)} options={SIDES} />
        {side !== 'none' && (
          <div className="mt-3">
            <Field label={side === 'kept' ? 'Quanto você já guardava' : 'Quanto já te devia'} hint="Sem contar as faturas e os Pix que entram a partir da data.">
              <MoneyInput valueCents={opening} onChangeCents={setOpening} />
            </Field>
          </div>
        )}
      </div>
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy || !name.trim() || !since}>{busy ? 'Salvando…' : 'Guardar'}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Voltar</Button>
      </div>
    </form>
  );
}
