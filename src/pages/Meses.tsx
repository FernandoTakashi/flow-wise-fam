// Mês a mês numa tela só: o que passou, o atual e o que já se sabe dos próximos.
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, availableText, bankKey, isOnce, type InvoiceView, type TimelineMonth } from '@/core';
import { BigMoney } from '@/components/BigMoney';
import { InvoiceDetail } from '@/components/bank/InvoiceDetail';
import { invoiceWhen } from '@/components/bank/names';
import { FixoSheet, type FixoRef } from '@/components/FixoSheet';
import { MonthStrip } from '@/components/meses/MonthStrip';
import { Spending } from '@/components/meses/Spending';
import { PageLoading } from '@/components/PageHeader';
import { H2, Row } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { useFixoIcon } from '@/hooks/use-fixo-icon';
import { useLast } from '@/hooks/use-last';
import { MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account } from '@/types';

const HORIZON = 12;

export default function Meses() {
  const { loading, timeline, selectedMonth, setSelectedMonth } = useFinance();
  const months = useMemo(() => (loading ? [] : timeline(HORIZON)), [loading, timeline]);
  if (loading || months.length === 0) return <PageLoading />;
  const at = months.findIndex((m) => m.month === selectedMonth.month && m.year === selectedMonth.year);
  return <Timeline months={months} start={at >= 0 ? at : months.findIndex((m) => m.when === 'now')} onMonth={setSelectedMonth} />;
}

function Timeline({ months, start, onMonth }: {
  months: TimelineMonth[]; start: number; onMonth: (f: { month: number; year: number }) => void;
}) {
  const { isPeriodLocked } = useFinance();
  const [picked, setIndex] = useState(start);
  const index = Math.min(picked, months.length - 1);
  // a fita responde na hora; as listas acompanham quando dá tempo
  const m = months[useDeferredValue(index)] ?? months[index];
  const { month, year } = m;
  useEffect(() => { onMonth({ month, year }); }, [month, year, onMonth]);

  const title = months[index];
  const net = m.inCents - m.outCents;
  const verb = m.when === 'past' ? (net < 0 ? 'Faltou' : 'Sobrou')
    : m.when === 'now' ? `Vai ${net < 0 ? 'faltar' : 'sobrar'}` : net < 0 ? 'Já falta' : 'Sobra antes de compras novas';
  const link = (tipo: string) => `/extrato?mes=${year}-${String(month + 1).padStart(2, '0')}&tipo=${tipo}`;

  return (
    <>
      <h1 className="mt-3 text-[34px] leading-tight" aria-live="polite">
        {MONTHS_PT[title.month]} <span className="font-medium text-muted-foreground">{title.year}</span>
      </h1>
      <MonthStrip months={months} index={index} onPick={setIndex} />

      <div className="lg:mt-6 lg:grid lg:grid-cols-[1.15fr_1fr] lg:gap-x-[72px]">
        <div>
          <p className="mt-5 font-semibold">{verb}{isPeriodLocked(month, year) && <span className="font-medium text-muted-foreground">, mês fechado</span>}</p>
          <BigMoney cents={net} className={cn(net < 0 && 'text-primary')} />
          <div className="mt-4 flex gap-7">
            <Flow to={m.when === 'future' ? undefined : link('entrada')} color="bg-good" label={m.when === 'past' ? 'Entrou' : m.when === 'now' ? 'Entra' : 'Vai entrar'} cents={m.inCents} />
            <Flow to={m.when === 'future' ? undefined : link('saida')} color="bg-primary" label={m.when === 'past' ? 'Saiu' : m.when === 'now' ? 'Sai' : 'Já vai sair'} cents={m.outCents} />
          </div>
          {m.when === 'now' && <p className="mt-3 text-[15px] text-muted-foreground">Já com o que ainda falta entrar e sair.</p>}
          {m.cashEndCents != null && (
            <p className="mt-3 text-[15px] text-muted-foreground">
              Só com o que já se sabe, as contas terminam {MONTHS_PT[month].toLowerCase()} com <span className={cn('whitespace-nowrap font-semibold', m.cashEndCents < 0 ? 'text-bad' : 'text-foreground')}>{formatBRL(m.cashEndCents)}</span>.
            </p>
          )}
          {m.when === 'future' && <CanSpend month={month} year={year} />}
          <Invoices month={month} year={year} future={m.when === 'future'} />
        </div>
        <div className="lg:-mt-5">
          <Fixos month={month} year={year} future={m.when === 'future'} />
          {m.when === 'future' ? <Expected m={m} /> : <><Spent month={month} year={year} /><Who month={month} year={year} /></>}
          <Saved month={month} year={year} />
        </div>
      </div>
    </>
  );
}

function Flow({ to, color, label, cents }: { to?: string; color: string; label: string; cents: number }) {
  const body = (
    <>
      <span className="flex items-center text-muted-foreground"><span className={cn('mr-[7px] h-[9px] w-[9px] rounded-[3px]', color)} />{label}{to && <ChevronRight className="ml-0.5 h-4 w-4" />}</span>
      <span className="block text-[20px] font-bold leading-snug">{formatBRL(cents)}</span>
    </>
  );
  return to ? <Link to={to} className="active:opacity-60">{body}</Link> : <div>{body}</div>;
}

function useMonthInvoices(month: number, year: number) {
  const { cards, invoiceView, invoiceShare } = useFinance();
  return useMemo(() => cards.map((card) => ({ card, view: invoiceView(card.id, month, year) }))
    .map((x) => ({ ...x, cents: Math.max(x.view.totalCents, x.view.totalCents + x.view.projectedCents - x.view.postedCents) }))
    // de outra pessoa sai da conta, mas não é gasto daqui
    .map((x) => ({ ...x, oursCents: Math.max(0, x.cents - invoiceShare(x.card.id, x.view).theirProjectedCents) }))
    .filter((x) => x.cents > 0).sort((a, b) => b.oursCents - a.oursCents || b.cents - a.cents), [cards, invoiceView, invoiceShare, month, year]);
}

function Invoices({ month, year, future }: { month: number; year: number; future: boolean }) {
  const { otherPeople } = useFinance();
  const list = useMonthInvoices(month, year);
  const user = (card: Account) => otherPeople.find((p) => p.id === card.otherPersonId)?.name;
  const [open, setOpen] = useState<{ card: Account; view: InvoiceView } | null>(null);
  const shown = useLast(open);
  const mes = MONTHS_PT[month].toLowerCase();
  if (list.length === 0) return null;
  return (
    <section>
      <H2 aside={formatBRL(list.reduce((s, x) => s + x.oursCents, 0))}>Faturas de {mes}</H2>
      {list.map(({ card, view, cents }) => (
        <Row key={card.id} bank={bankKey(card)} card name={accountLabel(card)} sub={user(card) ? `de ${user(card)}, fora da soma` : invoiceWhen(view)} late={view.phase === 'late'}
          tone={card.otherPersonId ? 'soft' : undefined} value={formatBRL(cents)} onClick={() => setOpen({ card, view })} />
      ))}
      {future && <p className="mt-3 text-[15px] text-muted-foreground">São as parcelas e os fixos já conhecidos.</p>}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={shown ? `${accountLabel(shown.card)}, ${mes}` : ''}>
        {shown && <div className="pt-2"><InvoiceDetail key={`${shown.card.id}${shown.view.refMonth}`} card={shown.card} view={shown.view} /></div>}
      </Sheet>
    </section>
  );
}

function Fixos({ month, year, future }: { month: number; year: number; future: boolean }) {
  const { recurrenceOccurrences } = useFinance();
  const iconOf = useFixoIcon();
  const [open, setOpen] = useState<FixoRef | null>(null);
  const all = useMemo(() => recurrenceOccurrences(month, year).filter((o) => !isOnce(o.recurrence)), [recurrenceOccurrences, month, year]);
  const bills = all.filter((o) => o.recurrence.kind === 'expense');
  const incomes = all.filter((o) => o.recurrence.kind === 'income');
  if (all.length === 0) return null;
  const count = (list: typeof all, done: string) => {
    const paid = list.filter((o) => o.status === 'paid').length;
    return `${paid} de ${list.length} ${done}${list.length > 1 ? 's' : ''}`;
  };
  const openNames = all.filter((o) => o.status !== 'paid').map((o) => o.recurrence.description);
  const missing = openNames.length > 1 ? `${openNames.slice(0, -1).join(', ')} e ${openNames[openNames.length - 1]}` : openNames[0];
  const text = future
    ? `${bills.length} a pagar, ${formatBRL(bills.reduce((s, o) => s + o.amountCents, 0))}`
    : [bills.length > 0 && count(bills, 'paga'), incomes.length > 0 && count(incomes, 'recebida')].filter(Boolean).join(', ');
  return (
    <section>
      <H2 aside={<Link to="/fixos" className="font-semibold text-foreground">Ver todas</Link>}>Contas fixas</H2>
      <p className="text-muted-foreground">{text}{!future && openNames.length > 0 && openNames.length <= 4 ? `. ${openNames.length > 1 ? 'Faltam' : 'Falta'} ${missing}` : ''}.</p>
      <div className="mt-3 flex flex-wrap gap-[7px]">
        {[...bills, ...incomes].map((o) => {
          const paid = o.status === 'paid'; const income = o.recurrence.kind === 'income'; const Icon = iconOf(o.recurrence);
          return (
            <button key={o.recurrence.id} type="button" onClick={() => setOpen({ occ: o, month, year })}
              aria-label={`${o.recurrence.description}, ${formatBRL(o.amountCents)}, ${paid ? 'resolvido' : 'em aberto'}`} title={o.recurrence.description}
              className={cn('flex h-11 w-11 items-center justify-center rounded-[14px] border-2 font-semibold transition-[transform,background-color] active:scale-95',
                paid ? (income ? 'border-good bg-good text-white' : 'border-ink bg-ink text-white') : cn('border-dashed', income ? 'border-good text-good' : 'border-[#B5A89F]'))}>
              <Icon aria-hidden="true" className="h-5 w-5" />
            </button>
          );
        })}
      </div>
      <FixoSheet fixo={open} onClose={() => setOpen(null)} />
    </section>
  );
}

function Spent({ month, year }: { month: number; year: number }) {
  const undetailed = useMonthInvoices(month, year)
    .filter((x) => !x.card.otherPersonId).reduce((s, { view }) => s + (view.invoice?.bankTotalCents != null ? view.totalCents - view.postedCents : 0), 0);
  return <Spending month={month} year={year} undetailedCents={undetailed} />;
}

function Bar({ name, cents, top, tone = 'bg-ink' }: { name: string; cents: number; top: number; tone?: string }) {
  return (
    <div className="py-3">
      <div className="flex justify-between gap-4 font-semibold"><span className="truncate">{name}</span><span className="shrink-0">{formatBRL(cents)}</span></div>
      <div className="mt-2 h-2 rounded bg-muted"><div className={cn('grow h-full rounded', tone)} style={{ width: `${top > 0 ? (cents / top) * 100 : 0}%` }} /></div>
    </div>
  );
}

/** Mês que ainda não chegou: quanto dá para gastar nele, pelo dinheiro e pelo orçamento. */
function CanSpend({ month, year }: { month: number; year: number }) {
  const { available, today } = useFinance();
  const can = useMemo(() => available(month, year), [available, month, year]);
  if (!can || (can.cashCents === null && can.planCents === null)) return null;
  const say = availableText(can, today, true);
  return (
    <Link to="/orcamento" className="mt-5 flex items-center gap-2 border-y border-border py-4 active:opacity-60">
      <span className="min-w-0 flex-1">
        <span className={cn('block font-semibold', !say.ok && 'text-bad')}>{say.title}</span>
        <span className="mt-0.5 block text-[15px] text-muted-foreground">{say.text}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** Mês que ainda não chegou: o que já se sabe que vai sair. */
function Expected({ m }: { m: TimelineMonth }) {
  const { recurrenceOccurrences } = useFinance();
  const invoices = useMonthInvoices(m.month, m.year).reduce((s, x) => s + x.oursCents, 0);
  const ahead = recurrenceOccurrences(m.month, m.year).some((o) => isOnce(o.recurrence) && !o.onCard && o.status !== 'paid');
  const parts = [
    { name: 'Faturas já conhecidas', cents: invoices }, { name: ahead ? 'Fixos e o que você já lançou' : 'Fixos na conta', cents: Math.max(0, m.outCents - invoices) },
  ].filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
  if (parts.length === 0) return null;
  return (
    <section>
      <H2>Já comprometido</H2>
      {parts.map((p) => <Bar key={p.name} name={p.name} cents={p.cents} top={parts[0].cents} />)}
      <p className="mt-2 text-[15px] text-muted-foreground">Compra nova só entra aqui depois de feita.</p>
    </section>
  );
}

function Who({ month, year }: { month: number; year: number }) {
  const { spendByMember, jointSpendCents, unassignedSpendCents, memberName } = useFinance();
  const parts = useMemo(() => [
    ...spendByMember(month, year).map((r) => ({ name: memberName(r.memberId).split(' ')[0], cents: r.totalCents })),
    { name: 'Os dois', cents: jointSpendCents(month, year) },
  ].filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents), [spendByMember, jointSpendCents, memberName, month, year]);
  // sem ninguém definido não há o que comparar: a divisão é opcional
  if (parts.length === 0) return null;
  const none = unassignedSpendCents(month, year);
  const top = Math.max(none, ...parts.map((p) => p.cents));
  return (
    <section>
      <H2>Quem gastou</H2>
      {parts.map((p) => <Bar key={p.name} name={p.name} cents={p.cents} top={top} />)}
      {none > 0 && <Bar name="Sem definição" cents={none} top={top} tone="bg-[#CDC2BB]" />}
    </section>
  );
}

function Saved({ month, year }: { month: number; year: number }) {
  const { budgetSummary } = useFinance();
  const saved = useMemo(() => budgetSummary(month, year).investedThisMonthCents, [budgetSummary, month, year]);
  if (saved === 0) return null;
  return (
    <Link to="/investimentos" className="mt-8 flex min-h-[54px] items-center justify-between border-y border-border font-semibold">
      {saved > 0 ? 'Guardado nos investimentos' : 'Tirado dos investimentos'}
      <span className="flex items-center">{formatBRL(Math.abs(saved))}<ChevronRight className="ml-1 h-5 w-5 text-muted-foreground" /></span>
    </Link>
  );
}
