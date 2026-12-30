// De onde veio: as contas em etiquetas com o logo do banco, os cartões com cara de cartão.
import { Check } from 'lucide-react';
import { BankLogo } from '@/components/bank/BankLogo';
import { cardLook, firstName } from '@/components/bank/names';
import '@/components/bank/bank.css';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, BANK_NAME, bankKey } from '@/core';
import { cn } from '@/lib/utils';
import type { Account } from '@/types';

export function SourceStrip({ kind, value, onPick }: { kind: 'account' | 'card'; value: string; onPick: (id: string) => void }) {
  const { accounts, memberName } = useFinance();
  const card = kind === 'card';
  const list = accounts.filter((a) => !a.archived && (a.kind === 'card') === card);
  const owner = (a: Account) => (a.bank?.ownerId ? firstName(memberName(a.bank.ownerId)) : '');
  return (
    <div className="mt-4">
      <p className="text-[15px] text-muted-foreground">
        {card ? 'Compras no crédito. Toque pra ver um cartão só.' : 'Pix, boleto, débito e depósitos. Toque pra ver uma conta só.'}
      </p>
      <div className="no-bar -mx-[22px] flex snap-x scroll-px-[22px] gap-2.5 overflow-x-auto px-[22px] py-2.5 lg:mx-0 lg:flex-wrap lg:px-0">
        {list.map((a) => {
          const on = a.id === value; const bank = bankKey(a);
          const tick = on && <span aria-hidden="true" className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-white text-ink"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>;
          const common = { type: 'button' as const, 'aria-pressed': on, onClick: () => onPick(on ? '' : a.id) };
          return card ? (
            <button key={a.id} {...common} data-look={cardLook(a)} aria-label={`Cartão ${accountLabel(a)}${owner(a) ? ` de ${owner(a)}` : ''}`}
              className={cn('mini-card relative flex h-[84px] w-[134px] shrink-0 snap-start flex-col justify-between rounded-[13px] p-2.5 text-left text-white transition-[transform,opacity] active:scale-[.97]', value && !on && 'opacity-45')}>
              <span className={cn('line-clamp-2 text-[14px] font-semibold leading-tight', on && 'pr-5')}>{accountLabel(a)}</span>
              <span className="flex items-end justify-between gap-2 text-[13px] leading-none"><span className="truncate">{owner(a)}</span>{a.bank?.number && <span>{a.bank.number}</span>}</span>
              {tick}
            </button>
          ) : (
            <button key={a.id} {...common}
              className={cn('relative flex h-[60px] shrink-0 snap-start items-center gap-2.5 rounded-[18px] pl-2.5 pr-4 text-left transition-[transform,opacity] active:scale-[.97]', on ? 'bg-ink text-white' : 'bg-muted', value && !on && 'opacity-55')}>
              <span data-bank={bank} className={cn('bank-tone block h-9 w-9 overflow-hidden rounded-[11px]', bank === 'itau' ? 'p-[3px]' : 'p-[7px]')}><BankLogo bank={bank} /></span>
              <span><span className="block font-semibold leading-tight">{bank === 'outro' ? accountLabel(a) : BANK_NAME[bank]}</span>{owner(a) && <span className={cn('block text-[14px] leading-tight', !on && 'text-muted-foreground')}>{owner(a)}</span>}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
