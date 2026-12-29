// Contas da carteira nas cores e logos dos bancos. Tocar abre os últimos movimentos.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import * as Dialog from '@radix-ui/react-dialog';
import { useFinance } from '@/contexts/FinanceContext';
import { BANK_NAME, bankKey } from '@/core';
import { formatDayMonthShort } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account, Transaction } from '@/types';
import { BankLogo } from './BankLogo';
import { firstName } from './names';
import './bank.css';

const RECENT = 8;

export function AccountTiles() {
  const { spendingAccounts, accountBalanceCents, cashBalanceCents, memberName } = useFinance();
  const [open, setOpen] = useState<Account | null>(null);
  // a folha continua com o conteúdo enquanto desce
  const [shown, setShown] = useState<Account | null>(null);
  if (spendingAccounts.length === 0) return null;

  const title = (a: Account) => {
    const bank = bankKey(a);
    if (!a.bank || bank === 'outro') return a.name;
    return a.bank.ownerId ? `${BANK_NAME[bank]} de ${firstName(memberName(a.bank.ownerId))}` : BANK_NAME[bank];
  };

  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[21px] font-bold leading-tight tracking-[-0.02em]">Nas contas</h2>
        <span className="font-display text-[21px] font-bold leading-tight tracking-[-0.02em] tabular-nums">{formatBRL(cashBalanceCents())}</span>
      </div>
      <div className={cn('grid gap-2.5', spendingAccounts.length > 1 && 'grid-cols-2')}>
        {spendingAccounts.map((a) => (
          <button key={a.id} type="button" data-bank={bankKey(a)} onClick={() => { setShown(a); setOpen(a); }}
            className="bank-tone flex h-32 min-w-0 flex-col justify-between rounded-[20px] p-3.5 text-left transition-transform duration-150 active:scale-[.97] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-accent lg:h-[150px]">
            <span className="block h-[46px] w-[46px] lg:h-[58px] lg:w-[58px]"><BankLogo bank={bankKey(a)} /></span>
            <span className="block min-w-0">
              <span className="block truncate text-[13.5px] font-semibold leading-tight">{title(a)}</span>
              <span className="block truncate font-display text-[21px] font-bold leading-tight tracking-[-0.02em] tabular-nums lg:text-[26px]">{formatBRL(accountBalanceCents(a.id))}</span>
            </span>
          </button>
        ))}
      </div>

      <Dialog.Root open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[70] bg-[#22140F]/45 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content aria-describedby={undefined}
            className="bank-sheet fixed inset-x-0 bottom-0 z-[71] mx-auto max-h-[88dvh] max-w-[480px] overflow-y-auto rounded-t-[28px] bg-background focus:outline-none">
            {shown && <AccountSheet account={shown} title={title(shown)} />}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}

const signed = (t: Transaction): number =>
  (t.kind === 'income' || (t.kind === 'transfer' && t.transferCredit) ? t.amountCents : -t.amountCents);

function AccountSheet({ account, title }: { account: Account; title: string }) {
  const { transactions, today, accountBalanceCents } = useFinance();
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

  return (
    <>
      <header data-bank={bankKey(account)} className="bank-tone px-[22px] pb-[22px] pt-6">
        <span className="mb-4 block h-16 w-16"><BankLogo bank={bankKey(account)} /></span>
        <Dialog.Title className="font-sans text-[14px] font-semibold tracking-normal">{title}{bank?.number ? `, final ${bank.number}` : ''}</Dialog.Title>
        <div className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em] tabular-nums">{formatBRL(balance)}</div>
        {check && <div className="text-[13.5px] font-semibold">{check}</div>}
      </header>
      <div className="px-[22px] pb-[calc(24px+env(safe-area-inset-bottom))] pt-2.5">
        {recent.length === 0 && <p className="py-6 text-sm text-muted-foreground">Nenhum movimento nesta conta ainda.</p>}
        <ul>
          {recent.map((t) => {
            const v = signed(t);
            const note = t.investMove ? 'investimento' : t.kind === 'transfer' ? 'entre contas' : null;
            return (
              <li key={t.id} className="flex justify-between gap-3.5 border-b border-border py-3 text-[15px]">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{merchantName(t.description)}</span>
                  <span className="block text-[14px] text-muted-foreground">{formatDayMonthShort(t.date)}{note ? `, ${note}` : ''}</span>
                </span>
                <strong className={cn('shrink-0 tabular-nums', v > 0 && !note && 'text-[#17704A]')}>
                  {v > 0 ? '+' : '−'}{formatBRL(Math.abs(v)).replace(/^R\$\s*/, '')}
                </strong>
              </li>
            );
          })}
        </ul>
        <div className="mt-[18px] flex gap-2.5">
          <Link to="/lancamentos" className="flex h-[46px] items-center rounded-[14px] bg-[#EFE6DF] px-5 font-bold">Ver lançamentos</Link>
          <Dialog.Close className="h-[46px] rounded-[14px] bg-[#EFE6DF] px-5 font-bold">Fechar</Dialog.Close>
        </div>
      </div>
    </>
  );
}
