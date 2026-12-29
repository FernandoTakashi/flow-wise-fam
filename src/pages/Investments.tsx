import { useMemo } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { investMoves, investmentRate, investmentTitle } from '@/core';
import { PageHeader, EmptyState } from '@/components/PageHeader';
import { formatBRL } from '@/lib/money';
import { formatDayMonth, formatFullDate, MONTHS_PT, spDateISO } from '@/lib/dates';
import type { Investment } from '@/types';
import { cn } from '@/lib/utils';
import { ArrowDownLeft, ArrowUpRight, PiggyBank } from 'lucide-react';

const POS = 'text-[#1F7A52]';
const NEG = 'text-[#C8452F]';

export default function Investments() {
  const {
    loading, investments, transactions, selectedMonth, accountName, memberName, totalInvestedCents, budgetSummary,
  } = useFinance();
  const { month, year } = selectedMonth;
  const mes = MONTHS_PT[month].toLowerCase();

  const moves = useMemo(() => investMoves({ transactions }, month, year), [transactions, month, year]);

  if (loading) return <div className="h-64 animate-pulse rounded-[18px] bg-muted" />;

  // rendimento só do que o banco informou quanto foi aplicado
  const known = investments.filter((i) => i.appliedCents != null);
  const gain = known.reduce((s, i) => s + i.balanceCents - i.appliedCents!, 0);
  const { investedThisMonthCents: saved, poupancaTargetCents: target } = budgetSummary(month, year);
  const refreshedAt = investments.map((i) => i.refreshedAt).sort()[0];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investimentos"
        subtitle={`Direto dos bancos conectados${refreshedAt ? ` · lido em ${formatFullDate(spDateISO(new Date(refreshedAt)))}` : ''}`}
      />

      <div className="grid gap-3.5 md:grid-cols-3">
        <Tile dark label="Saldo hoje" value={formatBRL(totalInvestedCents())}
          hint={investments.length === 0 ? 'nenhuma aplicação ativa'
            : investments.length === 1 ? '1 aplicação ativa' : `${investments.length} aplicações ativas`} />
        <Tile label="Rendeu até agora" value={known.length > 0 ? formatBRL(gain) : '—'}
          valueClass={known.length > 0 ? (gain >= 0 ? POS : NEG) : undefined}
          hint={known.length > 0 ? 'saldo menos o valor aplicado'
            : investments.length > 0 ? 'o banco não informou o valor aplicado' : 'nada aplicado agora'} />
        <Tile label={`Guardado em ${mes}`} value={formatBRL(saved)} valueClass={saved < 0 ? NEG : undefined}
          hint={target > 0 ? `meta de 20%: ${formatBRL(target)}` : 'aplicado menos resgatado'} />
      </div>

      {investments.length === 0 ? (
        <EmptyState icon={<PiggyBank className="h-10 w-10" />} title="Nenhuma aplicação ativa"
          hint="Quando houver saldo aplicado em um banco conectado, ele aparece aqui sozinho." />
      ) : (
        <section className="overflow-hidden rounded-[18px] border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3.5 font-display text-[15.5px] font-bold text-foreground">Aplicações</h2>
          <ul className="divide-y divide-border">
            {investments.map((i) => <InvestmentRow key={i.id} i={i} owner={i.memberId ? memberName(i.memberId).split(' ')[0] : null} />)}
          </ul>
        </section>
      )}

      <section className="overflow-hidden rounded-[18px] border border-border bg-card">
        <h2 className="border-b border-border px-5 py-3.5 font-display text-[15.5px] font-bold text-foreground">
          Aplicações e resgates de {mes}
        </h2>
        {moves.length === 0 ? (
          <p className="px-5 py-5 text-[13px] text-muted-foreground">Nada aplicado nem resgatado nesse mês.</p>
        ) : (
          <ul className="divide-y divide-border">
            {moves.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                {t.transferCredit
                  ? <ArrowDownLeft className={cn('h-4 w-4 shrink-0', NEG)} aria-hidden />
                  : <ArrowUpRight className={cn('h-4 w-4 shrink-0', POS)} aria-hidden />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-semibold text-foreground">{t.description}</p>
                  <p className="truncate text-[12px] text-muted-foreground">{formatDayMonth(t.date)} · {accountName(t.accountId)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-[13.5px] font-bold tabular-nums text-foreground">{formatBRL(t.amountCents)}</p>
                  <p className={cn('text-[12px]', t.transferCredit ? NEG : POS)}>{t.transferCredit ? 'resgatado' : 'aplicado'}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function InvestmentRow({ i, owner }: { i: Investment; owner: string | null }) {
  const gain = i.appliedCents == null ? null : i.balanceCents - i.appliedCents;
  const details = [
    owner && `De ${owner}`,
    investmentRate(i),
    i.purchaseDate && `desde ${formatFullDate(i.purchaseDate)}`,
    i.dueDate && `vence em ${formatFullDate(i.dueDate)}`,
  ].filter(Boolean);
  return (
    <li className="flex items-start justify-between gap-4 px-5 py-3.5">
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-snug text-foreground">{investmentTitle(i.name)}</p>
        <p className="mt-0.5 text-[12px] leading-relaxed text-muted-foreground">{details.join(' · ')}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[15px] font-bold tabular-nums text-foreground">{formatBRL(i.balanceCents)}</p>
        {i.appliedCents != null && gain != null && (
          <>
            <p className="text-[12px] tabular-nums text-muted-foreground">aplicado {formatBRL(i.appliedCents)}</p>
            <p className={cn('text-[12px] tabular-nums', gain >= 0 ? POS : NEG)}>{gain >= 0 ? 'rendeu' : 'caiu'} {formatBRL(Math.abs(gain))}</p>
          </>
        )}
      </div>
    </li>
  );
}

function Tile({ label, value, hint, valueClass, dark }: { label: string; value: string; hint?: string; valueClass?: string; dark?: boolean }) {
  return (
    <div className={cn('rounded-2xl border px-[18px] py-4', dark ? 'border-ink bg-ink' : 'border-border bg-card')}>
      <p className={cn('text-[11.5px] font-semibold', dark ? 'text-[#9C8A80]' : 'text-[#7E6E66]')}>{label}</p>
      <p className={cn('text-[22px] font-bold tabular-nums', dark ? 'text-on-ink' : 'text-foreground', valueClass)}>{value}</p>
      {hint && <p className={cn('text-[12px]', dark ? 'text-[#9C8A80]' : 'text-muted-foreground')}>{hint}</p>}
    </div>
  );
}
