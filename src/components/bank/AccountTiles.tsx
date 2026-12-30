// Contas lado a lado nas cores dos bancos. Tocar abre os últimos movimentos.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { bankKey } from '@/core';
import { useLast } from '@/hooks/use-last';
import { formatDayMonthShort } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account, Transaction } from '@/types';
import { H2 } from '@/components/Row';
import { Sheet, SheetTitle } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { BankLogo } from './BankLogo';
import { accountTitle } from './names';
import './bank.css';

const RECENT = 8;
const TILE = 'flex h-[122px] w-[148px] shrink-0 snap-start flex-col justify-between rounded-[20px] p-3.5 text-left transition-transform duration-150 active:scale-[.97]';

export function AccountTiles() {
  const { spendingAccounts, accountBalanceCents, cashBalanceCents, totalInvestedCents, memberName } = useFinance();
  const [open, setOpen] = useState<Account | null>(null);
  const shown = useLast(open);
  const invested = totalInvestedCents();
  if (spendingAccounts.length === 0) return null;

  return (
    <section>
      <H2 aside={formatBRL(cashBalanceCents())}>Contas</H2>
      <div className="no-bar -mx-[22px] flex snap-x snap-mandatory scroll-px-[22px] gap-2.5 overflow-x-auto px-[22px] pt-1.5 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0">
        {spendingAccounts.map((a) => (
          <button key={a.id} type="button" data-bank={bankKey(a)} onClick={() => setOpen(a)} className={cn('bank-tone lg:w-auto', TILE)}>
            <span className="block h-8 w-8"><BankLogo bank={bankKey(a)} /></span>
            <TileText label={accountTitle(a, memberName)} cents={accountBalanceCents(a.id)} />
          </button>
        ))}
        {invested > 0 && (
          <Link to="/investimentos" className={cn('bg-muted lg:w-auto', TILE)}>
            <span />
            <TileText label="Guardado" cents={invested} />
          </Link>
        )}
      </div>
      {shown && <AccountSheet account={shown} open={!!open} onClose={() => setOpen(null)} />}
    </section>
  );
}

const TileText = ({ label, cents }: { label: string; cents: number }) => (
  <span className="block min-w-0">
    <span className="block truncate text-[14px]">{label}</span>
    <span className="block truncate text-[18px] font-bold leading-snug">{formatBRL(cents)}</span>
  </span>
);

const signed = (t: Transaction): number =>
  (t.kind === 'income' || (t.kind === 'transfer' && t.transferCredit) ? t.amountCents : -t.amountCents);

function AccountSheet({ account, open, onClose }: { account: Account; open: boolean; onClose: () => void }) {
  const { transactions, today, accountBalanceCents, memberName } = useFinance();
  const balance = accountBalanceCents(account.id);
  const recent = transactions
    .filter((t) => t.accountId === account.id && t.date <= today && t.status === 'cleared')
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  const bank = account.bank;
  const when = bank?.syncedAt
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(bank.syncedAt))
    : null;
  const check = !bank || bank.balanceCents == null ? null
    : bank.balanceCents === balance ? `Igual ao banco${when ? `, atualizado em ${when}` : ''}`
      : `No banco: ${formatBRL(bank.balanceCents)}${when ? `, em ${when}` : ''}`;
  const title = accountTitle(account, memberName);

  return (
    <Sheet open={open} onClose={onClose} title={title} header={(
      <header data-bank={bankKey(account)} className="bank-tone px-6 pb-6 pt-6">
        <span className="mb-4 block h-12 w-12"><BankLogo bank={bankKey(account)} /></span>
        <SheetTitle className="font-sans text-[15px] font-semibold tracking-normal">{title}{bank?.number ? `, final ${bank.number}` : ''}</SheetTitle>
        <div className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(balance)}</div>
        {check && <div className="text-[14px]">{check}</div>}
      </header>
    )}>
      {recent.length === 0 && <p className="py-6 text-muted-foreground">Nenhum movimento nesta conta ainda.</p>}
      <ul>
        {recent.map((t) => {
          const v = signed(t);
          const note = t.investMove ? 'investimento' : t.kind === 'transfer' ? 'entre contas' : null;
          return (
            <li key={t.id} className="flex justify-between gap-4 border-b border-border py-3">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{merchantName(t.description)}</span>
                <span className="block text-[14px] text-muted-foreground">{formatDayMonthShort(t.date)}{note ? `, ${note}` : ''}</span>
              </span>
              <span className={cn('shrink-0 font-semibold', v > 0 && !note && 'text-good', note && 'text-muted-foreground')}>
                {v > 0 ? '+ ' : ''}{formatBRL(Math.abs(v))}
              </span>
            </li>
          );
        })}
      </ul>
      <Button asChild variant="secondary" className="mt-5 w-full"><Link to={`/extrato?conta=${account.id}`}>Ver no extrato</Link></Button>
    </Sheet>
  );
}
