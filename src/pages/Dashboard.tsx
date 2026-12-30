import { Children, useMemo, useState, type ReactNode } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { MoneyInput } from '@/components/MoneyInput';
import { PageHeader } from '@/components/PageHeader';
import { OnboardingTip } from '@/components/OnboardingTip';
import { useToast } from '@/hooks/use-toast';
import { formatBRL } from '@/lib/money';
import { MONTHS_PT, formatDayMonthShort, isoParts } from '@/lib/dates';
import { cn, SHEET_DIALOG_CLASS } from '@/lib/utils';
import { Repeat, TrendingUp, Lock } from 'lucide-react';
import { accountLabel, bankKey, invoiceLeftCents } from '@/core';
import { FreeMoney } from '@/components/FreeMoney';
import { AccountTiles } from '@/components/bank/AccountTiles';
import { BankLogo } from '@/components/bank/BankLogo';
import { CardWallet } from '@/components/bank/CardWallet';
import { phaseLong } from '@/components/bank/phase';
import type { OccurrenceView } from '@/contexts/FinanceContext';

export default function Dashboard() {
  const {
    loading, selectedMonth, today, monthSummary, cards, invoiceView, recurrenceOccurrences,
    spendingAccounts, members, memberName, userId, isPeriodLocked, spendByMember, jointSpendCents, unassignedSpendCents,
    markRecurrenceOccurrence,
  } = useFinance();
  const { toast } = useToast();
  const { month, year } = selectedMonth;
  const locked = isPeriodLocked(month, year);
  const mesLower = MONTHS_PT[month].toLowerCase();

  const { y: curY, m: curM } = isoParts(today);
  const rel: 'past' | 'current' | 'future' =
    year < curY || (year === curY && month < curM) ? 'past'
      : year > curY || (year === curY && month > curM) ? 'future'
        : 'current';

  const summary = useMemo(() => monthSummary(month, year), [monthSummary, month, year]);
  const pending = useMemo(
    () => recurrenceOccurrences(month, year).filter((o) => o.status !== 'paid'),
    [recurrenceOccurrences, month, year],
  );
  const pendingExpenses = useMemo(
    () => pending.filter((o) => o.recurrence.kind === 'expense' && !o.onCard),
    [pending],
  );
  const pendingIncomes = useMemo(() => pending.filter((o) => o.recurrence.kind === 'income'), [pending]);
  const openInvoices = useMemo(
    // a fatura do mês passado vence no começo deste: enquanto não for paga, continua na lista
    () => (rel === 'current' ? [new Date(year, month - 1, 1), new Date(year, month, 1)] : [new Date(year, month, 1)])
      .flatMap((ref) => cards.map((card) => {
        const view = invoiceView(card.id, ref.getMonth(), ref.getFullYear());
        return { card, view, fixedCents: view.projectedCents - view.postedCents, leftCents: invoiceLeftCents(view) };
      })).filter((x) => x.leftCents > 0),
    [cards, invoiceView, month, year, rel],
  );
  const ranking = useMemo(() => {
    const indiv = spendByMember(month, year)
      .filter((r) => r.totalCents > 0)
      .map((r) => ({ key: r.memberId, label: memberName(r.memberId), totalCents: r.totalCents }));
    const joint = jointSpendCents(month, year);
    const all = joint > 0 ? [...indiv, { key: '__joint__', label: 'Em conjunto', totalCents: joint }] : indiv;
    all.sort((a, b) => b.totalCents - a.totalCents);
    const none = unassignedSpendCents(month, year);
    return none > 0 ? [...all, { key: '__none__', label: 'Sem definição', totalCents: none }] : all;
  }, [spendByMember, jointSpendCents, unassignedSpendCents, memberName, month, year]);
  const rankTop = Math.max(0, ...ranking.map((r) => r.totalCents));

  const aPagarTotal = pendingExpenses.reduce((s, o) => s + o.amountCents, 0)
    + openInvoices.reduce((s, x) => s + x.leftCents, 0);
  const aReceberTotal = pendingIncomes.reduce((s, o) => s + o.amountCents, 0);

  // Se o dinheiro dá até a próxima entrada é com o FreeMoney; aqui é só o que o mês rendeu e gastou.
  const resultRealized = summary.incomeRealizedCents - summary.expenseRealizedCents;
  const resultExpected = summary.pendingIncomeCents - summary.pendingExpenseCents;
  const hero = rel === 'current'
    ? {
      label: `Resultado de ${mesLower}`,
      value: resultRealized + resultExpected,
      note: `Tudo que entrou e saiu em ${mesLower}, já com o que ainda falta. A fatura que vence no começo do mês seguinte conta aqui.`,
      stats: [
        { label: 'Entradas', value: summary.incomeRealizedCents + summary.pendingIncomeCents },
        { label: 'Saídas', value: summary.expenseRealizedCents + summary.pendingExpenseCents },
      ],
    }
    : rel === 'past'
      ? {
        label: `Resultado de ${mesLower}`,
        value: resultRealized,
        note: `Entradas menos saídas realizadas com competência em ${mesLower}.`,
        stats: [
          { label: 'Entradas', value: summary.incomeRealizedCents },
          { label: 'Saídas', value: summary.expenseRealizedCents },
          { label: 'Resultado', value: resultRealized },
        ],
      }
      : {
        label: `Previsto para ${mesLower}`,
        value: resultExpected,
        note: `Entradas menos saídas previstas para ${mesLower} (regime de competência).`,
        stats: [
          { label: 'A receber', value: summary.pendingIncomeCents },
          { label: 'A pagar', value: summary.pendingExpenseCents },
          { label: 'Resultado', value: resultExpected },
        ],
      };

  const [fixo, setFixo] = useState<OccurrenceView | null>(null);
  const [fixoAmount, setFixoAmount] = useState(0);
  const [fixoPayer, setFixoPayer] = useState(userId ?? '');
  const [fixoDate, setFixoDate] = useState(today);
  const [fixoShared, setFixoShared] = useState(false);
  const [fixoAccount, setFixoAccount] = useState('');
  const [busy, setBusy] = useState(false);

  if (loading) return <DashboardSkeleton />;

  const confirmFixo = async () => {
    if (busy) return;
    if (!fixo || fixoAmount < 0) { toast({ title: 'Valor inválido', variant: 'destructive' }); return; }
    setBusy(true);
    try {
      await markRecurrenceOccurrence(
        fixo.recurrence.id, month, year, fixoAmount, fixoPayer || null,
        fixoDate || undefined, fixoShared, fixo.onCard ? undefined : fixoAccount || undefined,
      );
      toast({ title: fixo.onCard ? 'Lançado no cartão' : 'Marcado como pago' });
      setFixo(null);
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const openFixo = (o: OccurrenceView) => {
    setFixo(o); setFixoAmount(o.amountCents); setFixoPayer(userId ?? ''); setFixoDate(today);
    setFixoShared(o.recurrence.shared);
    const recAcc = spendingAccounts.find((a) => a.id === o.recurrence.accountId);
    setFixoAccount(recAcc?.id ?? spendingAccounts[0]?.id ?? '');
  };

  const occMeta = (o: OccurrenceView, late: boolean) => {
    const day = formatDayMonthShort(o.dueDateISO);
    const what = o.recurrence.kind === 'income' ? (late ? 'era pra entrar' : 'entra') : (late ? 'venceu' : 'vence');
    const extra = o.status === 'pending' ? ', conta já chegou' : o.recurrence.autopay ? ', débito automático' : '';
    return `${what} ${day}${extra}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Início" subtitle={`Competência de ${MONTHS_PT[month]} de ${year}`} extra={locked ? <LockPill /> : undefined} />

      <OnboardingTip pageKey="dashboard" title="Toque em uma conta ou em um cartão">
        Contas e cartões mostram sempre a situação de hoje, direto do banco. As listas de baixo seguem o mês escolhido lá em cima.
      </OnboardingTip>

      <div className="grid gap-x-14 gap-y-9 pt-2 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
        <div className="space-y-9"><FreeMoney /><AccountTiles /></div>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1"><CardWallet /></div>

        <div className="space-y-9">
          <ListSection title={rel === 'past' ? 'Ficou sem pagar' : 'Falta pagar'} total={aPagarTotal} empty="Nada em aberto.">
            {openInvoices.map(({ card, view, fixedCents, leftCents }) => (
              <PendRow
                key={`${card.id}-${view.dueISO}`}
                icon={<BankLogo bank={bankKey(card)} />}
                bank={bankKey(card)}
                name={`Fatura ${accountLabel(card)}`}
                meta={phaseLong(view)}
                late={view.phase === 'late'}
                value={formatBRL(leftCents)}
                valueSub={fixedCents > 0 ? `com ${formatBRL(fixedCents)} de fixos` : undefined}
              />
            ))}
            {pendingExpenses.map((o) => {
              const late = o.dueDateISO < today;
              return (
                <PendRow
                  key={o.recurrence.id}
                  icon={<Repeat className="h-5 w-5" />}
                  name={o.recurrence.description}
                  meta={occMeta(o, late)}
                  late={late}
                  value={formatBRL(o.amountCents)}
                  valueSub={o.amountCents !== o.estimatedCents ? `previsto ${formatBRL(o.estimatedCents)}` : undefined}
                  button={{ label: 'Paguei', onClick: () => openFixo(o), disabled: locked }}
                />
              );
            })}
          </ListSection>

          {(pendingIncomes.length > 0 || rel !== 'past') && (
            <ListSection title="Falta receber" total={aReceberTotal} empty="Nada previsto.">
              {pendingIncomes.map((o) => (
                <PendRow
                  key={o.recurrence.id}
                  icon={<TrendingUp className="h-5 w-5" />}
                  name={o.recurrence.description}
                  meta={occMeta(o, o.dueDateISO < today)}
                  late={o.dueDateISO < today}
                  value={formatBRL(o.amountCents)}
                  button={{ label: 'Recebi', onClick: () => openFixo(o), disabled: locked }}
                />
              ))}
            </ListSection>
          )}

          <section>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className={SECTION_TITLE}>{hero.label}</h2>
              <span className={cn(SECTION_TITLE, 'shrink-0 tabular-nums', hero.value < 0 && 'text-[#B3321C]')}>{formatBRL(hero.value)}</span>
            </div>
            <p className="mt-1 text-[14px] text-muted-foreground">{hero.note}</p>
            <dl className="mt-2">
              {hero.stats.map((s) => (
                <div key={s.label} className="flex justify-between border-b border-border py-2.5 text-[15px]">
                  <dt>{s.label}</dt><dd className="font-semibold tabular-nums">{formatBRL(s.value)}</dd>
                </div>
              ))}
            </dl>
          </section>

          {ranking.length > 0 && (
            <section>
              <h2 className={SECTION_TITLE}>Quem gastou</h2>
              <p className="mb-3 mt-1 text-[14px] text-muted-foreground">Despesas de {mesLower}, com o cartão no mês da fatura.</p>
              <div className="space-y-3">
                {ranking.map((r, i) => (
                  <div key={r.key} className="space-y-1.5 text-[15px]">
                    <div className="flex justify-between">
                      <span className="font-semibold">{r.label}</span>
                      <span className="tabular-nums">{formatBRL(r.totalCents)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#E9DED6]">
                      <div className={cn('h-full rounded-full', r.key === '__none__' ? 'bg-[#BBA99E]' : i === 0 ? 'bg-ink' : 'bg-[#8A756A]')}
                        style={{ width: `${rankTop > 0 ? Math.min(100, Math.max(4, (r.totalCents / rankTop) * 100)) : 0}%` }} />
                    </div>
                  </div>
                ))}
                {ranking.some((r) => r.key === '__none__') && (
                  <p className="text-[14px] text-muted-foreground">
                    O banco não diz quem gastou. Se quiser separar, toque em “Quem?” no lançamento.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Dialog confirmar fixo */}
      <Dialog open={!!fixo} onOpenChange={(o) => !o && setFixo(null)}>
        <DialogContent className={cn("sm:max-w-md", SHEET_DIALOG_CLASS)}>
          <DialogHeader>
            <DialogTitle>{fixo?.recurrence.kind === 'income' ? 'Confirmar recebimento' : fixo?.onCard ? 'Lançar no cartão' : 'Confirmar pagamento'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">
              {fixo?.recurrence.description} · previsto <span className="tabular-nums">{fixo && formatBRL(fixo.estimatedCents)}</span>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Valor</Label>
                <MoneyInput valueCents={fixoAmount} onChangeCents={setFixoAmount} autoFocus />
              </div>
              <div className="space-y-2">
                <Label>{fixo?.recurrence.kind === 'income' ? 'Data' : 'Data da baixa'}</Label>
                <Input type="date" value={fixoDate} onChange={(e) => setFixoDate(e.target.value)} />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Deixe R$0,00 se você já sabe que não vai {fixo?.recurrence.kind === 'income' ? 'receber' : 'pagar'} isso esse mês — resolve sem pesar na projeção dos próximos meses.
            </p>
            {fixo?.onCard && (
              <p className="text-[11px] text-muted-foreground">A data da baixa decide em qual fatura o lançamento entra.</p>
            )}
            {fixo && !fixo.onCard && (
              <div className="space-y-2">
                <Label>{fixo.recurrence.kind === 'income' ? 'Conta que recebeu' : 'Debitar de'}</Label>
                <Select value={fixoAccount} onValueChange={setFixoAccount}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>{spendingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <Label>{fixo?.recurrence.kind === 'income' ? 'Quem recebeu' : 'Quem pagou'}</Label>
              <Select value={fixoPayer} onValueChange={setFixoPayer}>
                <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                <SelectContent>{members.map((m) => <SelectItem key={m.userId} value={m.userId}>{m.profile?.name ?? '—'}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {fixo?.recurrence.kind === 'expense' && members.length > 1 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={fixoShared} onChange={(e) => setFixoShared(e.target.checked)} />
                Gasto em conjunto (aparece em “em conjunto”, não no total individual)
              </label>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFixo(null)} disabled={busy}>Cancelar</Button>
            <Button onClick={confirmFixo} disabled={busy}>{busy ? 'Confirmando…' : 'Confirmar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LockPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#F2C98A] bg-[#4A3A2A]/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#B35A3A]">
      <Lock className="h-3 w-3" /> mês fechado
    </span>
  );
}

const SECTION_TITLE = 'font-display text-[21px] font-bold leading-tight tracking-[-0.02em]';

function ListSection({ title, total, empty, children }: { title: string; total: number; empty: string; children: ReactNode }) {
  const none = Children.count(children) === 0 || Children.toArray(children).length === 0;
  return (
    <section>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h2 className={SECTION_TITLE}>{title}</h2>
        <span className={cn(SECTION_TITLE, 'shrink-0 tabular-nums')}>{formatBRL(total)}</span>
      </div>
      {none ? <p className="py-3 text-[15px] text-muted-foreground">{empty}</p> : children}
    </section>
  );
}

function PendRow({ icon, bank, name, meta, late, value, valueSub, button }: {
  icon: ReactNode; bank?: string; name: string; meta: string; late?: boolean; value: string; valueSub?: string;
  button?: { label: string; onClick: () => void; disabled?: boolean };
}) {
  return (
    <div className="flex items-center gap-3 border-b border-border py-3 text-[15px]">
      <span data-bank={bank} className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', bank ? 'bank-tone p-[3px]' : 'bg-[#F1E7E0] text-[#6B4F42]')}>{icon}</span>
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate font-semibold">{name}</div>
        <div className={cn('text-[14px]', late ? 'font-medium text-[#B3321C]' : 'text-muted-foreground')}>{meta}</div>
      </div>
      <div className="shrink-0 text-right leading-tight">
        <div className="font-bold tabular-nums">{value}</div>
        {valueSub && <div className="text-[13px] tabular-nums text-muted-foreground">{valueSub}</div>}
      </div>
      {button && (
        <button type="button" onClick={button.onClick} disabled={button.disabled}
          className="h-10 shrink-0 rounded-xl bg-[#EFE6DF] px-3.5 text-[14px] font-bold transition-transform active:scale-[.97] disabled:opacity-40">
          {button.label}
        </button>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-9 pt-2 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="grid grid-cols-2 content-start gap-2.5">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-32 animate-pulse rounded-[20px] bg-muted" />)}
      </div>
      <div className="h-[480px] animate-pulse rounded-[28px] bg-muted" />
    </div>
  );
}
