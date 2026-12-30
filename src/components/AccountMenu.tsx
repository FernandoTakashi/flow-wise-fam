// O que não é do dia a dia: abre pelo botão do canto.
import { Link } from 'react-router-dom';
import { ChevronRight, LogOut } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { Sheet } from './Sheet';

const ITEMS = [
  { to: '/orcamento', label: 'Orçamento' },
  { to: '/fixos', label: 'Contas fixas' },
  { to: '/investimentos', label: 'Investimentos' },
  { to: '/ajustes?tab=integrações', label: 'Bancos conectados' },
  { to: '/dividir', label: 'Split CaRe' },
  { to: '/ajustes', label: 'Ajustes' },
];
const ROW = 'flex min-h-[54px] w-full items-center justify-between border-b border-border text-left font-semibold';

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
      {ITEMS.map((i) => (
        <Link key={i.label} to={i.to} onClick={onClose} className={ROW}>
          {i.label}<ChevronRight className="h-5 w-5 text-muted-foreground" />
        </Link>
      ))}
      <button type="button" className={cn(ROW, 'border-0 text-muted-foreground')} onClick={() => { onClose(); void supabase.auth.signOut(); }}>
        Sair<LogOut className="h-5 w-5" />
      </button>
    </Sheet>
  );
}
