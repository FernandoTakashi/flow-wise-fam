import type { ReactNode } from 'react';
import { CreditCard } from 'lucide-react';
import type { BankKey } from '@/core';
import { cn } from '@/lib/utils';
import { BankLogo } from './bank/BankLogo';
import './bank/bank.css';

/** Quadradinho da linha: logo do banco ou a inicial do nome. Cartão leva um cartãozinho no canto. */
export function Badge({ bank, name, card }: { bank?: BankKey; name: string; card?: boolean }) {
  if (card) {
    return (
      <span className="relative flex shrink-0">
        <Badge bank={bank} name={name} />
        <span aria-hidden="true" className="absolute -bottom-1.5 -right-1.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-ink text-white ring-2 ring-background">
          <CreditCard className="h-[10px] w-[10px]" strokeWidth={2.5} />
        </span>
      </span>
    );
  }
  return bank ? (
    <span data-bank={bank} className={cn('bank-tone block h-[38px] w-[38px] shrink-0 overflow-hidden rounded-[11px]', bank === 'itau' ? 'p-[3px]' : 'p-[7px]')}>
      <BankLogo bank={bank} />
    </span>
  ) : (
    <span aria-hidden="true" className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted font-bold">
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Linha de lista: quem, quando e quanto. Tocar abre o detalhe. */
export function Row({ bank, card, badge, name, sub, late, value, tone, extra, onClick }: {
  bank?: BankKey; card?: boolean; badge?: ReactNode; name: string; sub?: ReactNode; late?: boolean; value?: ReactNode;
  tone?: 'in' | 'soft'; extra?: ReactNode; onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick}
      className="flex w-full items-center gap-[13px] border-b border-border py-[13px] text-left transition-colors active:bg-muted/70 lg:hover:bg-muted/50">
      {badge ?? <Badge bank={bank} name={name} card={card} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{name}</span>
        {sub && <span className={cn('block truncate text-[14px]', late ? 'text-bad' : 'text-muted-foreground')}>{sub}</span>}
      </span>
      {extra}
      <span className={cn('shrink-0 font-semibold', tone === 'in' && 'text-good', tone === 'soft' && 'text-muted-foreground')}>{value}</span>
    </button>
  );
}

export const H2 = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-1 mt-10 flex items-baseline justify-between gap-3">
    <h2 className="text-[20px]">{children}</h2>
    {aside && <span className="shrink-0 text-[15px] text-muted-foreground">{aside}</span>}
  </div>
);
