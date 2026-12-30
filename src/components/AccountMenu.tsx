// O que não é do dia a dia: abre pelo botão do canto.
import { Link } from 'react-router-dom';
import { Landmark, LogOut, PiggyBank, Receipt, SlidersHorizontal, Split, Target } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { NavRow } from './ListRow';
import { Sheet } from './Sheet';
import { Button } from './ui/button';

const MONEY = [
  { to: '/fixos', label: 'Contas fixas', Icon: Receipt },
  { to: '/orcamento', label: 'Orçamento', Icon: Target },
  { to: '/investimentos', label: 'Investimentos', Icon: PiggyBank },
];
const MORE = [
  { to: '/ajustes/bancos', label: 'Bancos conectados', Icon: Landmark },
  { to: '/dividir', label: 'Split CaRe', Icon: Split },
  { to: '/ajustes', label: 'Ajustes', Icon: SlidersHorizontal },
];

export function AccountMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile, wallets, walletId, setWallet } = useFinance();
  return (
    <Sheet open={open} onClose={onClose} title={profile?.name?.split(' ')[0] ?? 'Conta'}>
      {wallets.length > 1 && (
        <div className="mb-2 mt-3 flex flex-wrap gap-2" role="group" aria-label="Carteira">
          {wallets.map((w) => (
            <button key={w.id} type="button" aria-pressed={w.id === walletId} onClick={() => { setWallet(w.id); onClose(); }}
              className={cn('h-11 rounded-full px-4 font-semibold', w.id === walletId ? 'bg-ink text-white' : 'bg-muted')}>
              {w.name}
            </button>
          ))}
        </div>
      )}
      <div className="mb-3 mt-4 grid grid-cols-[1fr_1.08fr_1.25fr] gap-2">
        {MONEY.map(({ to, label, Icon }) => (
          <Link key={to} to={to} onClick={onClose} className="flex h-[104px] flex-col justify-between rounded-[20px] bg-muted px-2.5 py-3.5 text-[14px] font-semibold leading-tight transition-transform active:scale-[.97]">
            <Icon aria-hidden="true" className="h-6 w-6" />{label}
          </Link>
        ))}
      </div>
      {MORE.map((i) => <NavRow key={i.to} {...i} onClick={onClose} />)}
      <Button variant="ghost" className="mt-3 w-full text-muted-foreground" onClick={() => { onClose(); void supabase.auth.signOut(); }}><LogOut className="mr-2 h-5 w-5" />Sair</Button>
    </Sheet>
  );
}
