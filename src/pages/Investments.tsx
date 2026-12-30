// O que está guardado, lido direto dos bancos conectados.
import { useMemo } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { investMoves, investmentRate, investmentTitle } from '@/core';
import { BigMoney } from '@/components/BigMoney';
import { EmptyState, PageHeader, PageLoading } from '@/components/PageHeader';
import { H2 } from '@/components/Row';
import { formatDayMonthShort, formatFullDate, MONTHS_PT, spDateISO } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Investment } from '@/types';

export default function Investments() {
  const { loading, today, investments, transactions, accountName, memberName, totalInvestedCents, budgetSummary } = useFinance();
  // os últimos meses juntos: o saldo é de hoje, então não depende do mês escolhido
  const months = useMemo(() => {
    const [y, m] = today.split('-').map(Number);
    return Array.from({ length: 6 }, (_, i) => new Date(y, m - 1 - i, 1))
      .map((d) => ({ month: d.getMonth(), year: d.getFullYear(), moves: investMoves({ transactions }, d.getMonth(), d.getFullYear()) }))
      .filter((x) => x.moves.length > 0);
  }, [transactions, today]);
  if (loading) return <PageLoading />;

  // rendimento só do que o banco informou quanto foi aplicado
  const known = investments.filter((i) => i.appliedCents != null);
  const gain = known.reduce((s, i) => s + i.balanceCents - i.appliedCents!, 0);
  const refreshedAt = investments.map((i) => i.refreshedAt).sort()[0];

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Investimentos" />
      <p className="font-semibold">Guardado hoje</p>
      <BigMoney cents={totalInvestedCents()} />
      <p className="mt-1 text-[15px] text-muted-foreground">
        {known.length > 0 && <><span className={cn('font-semibold', gain >= 0 ? 'text-good' : 'text-bad')}>{gain >= 0 ? 'Rendeu' : 'Caiu'} {formatBRL(Math.abs(gain))}</span> até agora. </>}
        {refreshedAt && `Lido do banco em ${formatFullDate(spDateISO(new Date(refreshedAt)))}.`}
      </p>

      {investments.length === 0 ? <EmptyState title="Nada aplicado agora" hint="Quando houver saldo aplicado num banco conectado, aparece aqui sozinho." /> : (
        <section>
          <H2>Aplicações</H2>
          <ul>{investments.map((i) => <InvestmentRow key={i.id} i={i} owner={i.memberId ? memberName(i.memberId).split(' ')[0] : null} />)}</ul>
        </section>
      )}

      {months.map(({ month, year, moves }) => {
        const { investedThisMonthCents: saved, poupancaTargetCents: target } = budgetSummary(month, year);
        return (
          <section key={`${year}-${month}`}>
            <H2 aside={`${saved < 0 ? 'saiu' : 'guardou'} ${formatBRL(Math.abs(saved))}`}>{MONTHS_PT[month]}</H2>
            {target > 0 && saved >= 0 && (
              <div className="mb-1 mt-2">
                <div className="h-2 overflow-hidden rounded bg-muted"><div className="grow h-full rounded bg-good" style={{ width: `${Math.min(100, (saved / target) * 100)}%` }} /></div>
                <p className="mt-1.5 text-[14px] text-muted-foreground">Meta de 20% da renda: {formatBRL(target)}</p>
              </div>
            )}
            <ul>
              {moves.map((t) => (
                <li key={t.id} className="flex justify-between gap-4 border-b border-border py-3">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{t.description}</span>
                    <span className="block truncate text-[14px] text-muted-foreground">{formatDayMonthShort(t.date)}, {accountName(t.accountId)}, {t.transferCredit ? 'resgatado' : 'aplicado'}</span>
                  </span>
                  <span className={cn('shrink-0 font-semibold', !t.transferCredit && 'text-good')}>{t.transferCredit ? '' : '+ '}{formatBRL(t.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function InvestmentRow({ i, owner }: { i: Investment; owner: string | null }) {
  const gain = i.appliedCents == null ? null : i.balanceCents - i.appliedCents;
  const details = [
    owner && `de ${owner}`, investmentRate(i), i.purchaseDate && `desde ${formatFullDate(i.purchaseDate)}`, i.dueDate && `vence ${formatFullDate(i.dueDate)}`,
  ].filter(Boolean).join(', ');
  return (
    <li className="flex justify-between gap-4 border-b border-border py-3">
      <span className="min-w-0">
        <span className="block font-semibold">{investmentTitle(i.name)}</span>
        <span className="block text-[14px] text-muted-foreground first-letter:uppercase">{details}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block font-semibold">{formatBRL(i.balanceCents)}</span>
        {gain != null && <span className={cn('block text-[14px]', gain >= 0 ? 'text-good' : 'text-bad')}>{gain >= 0 ? 'rendeu' : 'caiu'} {formatBRL(Math.abs(gain))}</span>}
      </span>
    </li>
  );
}
