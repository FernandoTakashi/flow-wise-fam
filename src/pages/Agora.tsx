// Como está o dinheiro hoje: quanto é livre até a próxima entrada, o que vem aí, contas e cartões.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { bankKey, isOnce, type CashEvent } from '@/core';
import { BalancePath } from '@/components/agora/BalancePath';
import { AccountTiles } from '@/components/bank/AccountTiles';
import { CardWallet } from '@/components/bank/CardWallet';
import { BigMoney } from '@/components/BigMoney';
import { FixoIcon } from '@/components/FixoIcon';
import { FixoQuestions } from '@/components/FixoQuestions';
import { OwedLine } from '@/components/others/OwedLine';
import { OthersSection, PersonSheet } from '@/components/others/People';
import { MonthPlan } from '@/components/plan/MonthPlan';
import { FixoSheet, type FixoRef } from '@/components/FixoSheet';
import { fixoWhen } from '@/components/fixoText';
import { EmptyState, PageLoading } from '@/components/PageHeader';
import { H2, Row } from '@/components/Row';
import { Button } from '@/components/ui/button';
import { balancePoints } from '@/lib/balanceCurve';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

const PREVIEW = 5;

export default function Agora() {
  const { loading, today, accounts, cards, recurrences, cashAhead, recurrenceOccurrences, invoiceView, owedUntil, othersBalances } = useFinance();
  const navigate = useNavigate();
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [fixo, setFixo] = useState<FixoRef | null>(null);
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const [personId, setPersonId] = useState<string | null>(null);
  const ahead = useMemo(() => cashAhead(), [cashAhead]);
  const owed = useMemo(() => owedUntil(), [owedUntil]);
  const points = useMemo(() => balancePoints(ahead, today), [ahead, today]);

  if (loading) return <PageLoading />;
  if (accounts.length === 0) {
    return (
      <div className="text-center">
        <EmptyState title="Conecte seu banco" hint="Contas, cartões e lançamentos aparecem aqui sozinhos." />
        <Button onClick={() => navigate('/ajustes/bancos')}>Conectar</Button>
      </div>
    );
  }

  const { freeCents, heldCents, events, next, later } = ahead;
  const short = freeCents < 0;
  const all = [...events, ...(next ? [next] : []), ...later];
  const rows = more ? all : all.slice(0, PREVIEW);

  const open = (e: CashEvent) => {
    if (e.source === 'invoice') setOpenCard(e.id);
    else if (e.source === 'fixo') {
      const occ = recurrenceOccurrences(e.month, e.year).find((o) => o.recurrence.id === e.id);
      if (occ) setFixo({ occ, month: e.month, year: e.year });
    } else navigate(`/extrato?lancamento=${e.id}`);
  };
  const when = (e: CashEvent) => {
    const rec = e.source === 'fixo' ? recurrences.find((r) => r.id === e.id) : undefined;
    const verb = rec && isOnce(rec) ? (e.late ? 'era para sair' : 'sai') : e.late ? (e.cents > 0 ? 'era pra entrar' : 'venceu') : e.cents > 0 ? 'entra' : e.source === 'scheduled' ? 'agendado,' : 'vence';
    // aqui a fatura já soma os fixos que ainda caem nela; no cartão aparece só o que entrou
    const invoice = e.source === 'invoice' ? invoiceView(e.id, e.month, e.year) : null;
    return `${verb} ${fixoWhen(e.dateISO, today)}, ${formatDayMonthShort(e.dateISO)}${invoice && invoice.projectedCents > invoice.postedCents ? ', com os fixos' : ''}`;
  };

  // dia escolhido na curva: o topo da tela passa a contar a história daquele dia
  const day = picked === null ? null : points[picked];
  const shown = day ? day.cents : freeCents;
  const dayText = (list: CashEvent[]) => {
    if (list.length === 0) return heldCents > 0 ? `O que está nas contas, sem os ${formatBRL(heldCents)} que são de outra pessoa.` : 'O que está nas contas neste momento.';
    const sum = list.reduce((a, e) => a + e.cents, 0);
    const big = [...list].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents))[0];
    return `${sum < 0 ? 'Sai' : 'Entra'} ${formatBRL(Math.abs(sum))}: ${big.label}${list.length > 1 ? ` e mais ${list.length - 1}` : ''}.`;
  };

  return (
    <div className="lg:grid lg:grid-cols-[1.15fr_1fr] lg:gap-x-[72px]">
      <div>
        <h1 className="mt-4 font-sans text-[16px] font-semibold tracking-normal">
          {day ? (day.dateISO ? `Saldo em ${formatDayMonthShort(day.dateISO)}` : 'Saldo agora')
            : `${short ? 'Falta' : 'Livre'}${next ? ` até ${formatDayMonthShort(next.dateISO)}` : ' hoje'}`}
        </h1>
        <BigMoney cents={shown} signed={!!day} className={cn(shown < 0 && 'text-primary')} />
        <p className="mt-1 min-h-[45px] max-w-[44ch] text-[15px] text-muted-foreground">
          {day ? dayText(day.events) : short ? 'O saldo de hoje não cobre tudo que sai antes da próxima entrada.' : 'É o que sobra depois de pagar tudo até lá.'}
          {!day && heldCents > 0 && ` Já sem os ${formatBRL(heldCents)} que você guarda para outra pessoa.`}
        </p>
        <OwedLine owed={owed} freeCents={freeCents} dated={!!next} hidden={!!day} onOpen={() => setPersonId(owed.people[0].person.id)} />
        <BalancePath points={points} picked={picked} onPick={setPicked} />

        <FixoQuestions className="mt-8" />
        <MonthPlan />
        {all.length > 0 && (
          <section>
            <H2>Próximos dias</H2>
            {rows.map((e) => {
              const card = e.source === 'invoice' ? cards.find((c) => c.id === e.id) : undefined;
              const rec = e.source === 'fixo' ? recurrences.find((r) => r.id === e.id) : undefined;
              return (
                <Row key={e.key} bank={card ? bankKey(card) : undefined} card={!!card} badge={rec && <FixoIcon rec={rec} />} name={e.label}
                  sub={when(e)} late={e.late} tone={e.cents > 0 ? 'in' : undefined}
                  value={`${e.cents > 0 ? '+ ' : ''}${formatBRL(Math.abs(e.cents))}`} onClick={() => open(e)} />
              );
            })}
            {all.length > PREVIEW && (
              <Button variant="secondary" size="sm" className="mt-4" onClick={() => setMore((v) => !v)}>
                {more ? 'Ver menos' : `Ver mais ${all.length - PREVIEW} até ${formatDayMonthShort(all[all.length - 1].dateISO)}`}
              </Button>
            )}
          </section>
        )}
      </div>
      <div className="lg:-mt-6">
        <AccountTiles />
        <OthersSection />
        {cards.length > 0 && <><H2>Cartões</H2><div className="pt-1.5"><CardWallet openId={openCard} onOpen={setOpenCard} /></div></>}
      </div>
      <FixoSheet fixo={fixo} onClose={() => setFixo(null)} />
      <PersonSheet balance={othersBalances().find((b) => b.person.id === personId) ?? null} onClose={() => setPersonId(null)} />
    </div>
  );
}
