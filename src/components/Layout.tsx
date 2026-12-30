// Casca do app: três telas numa barra flutuante e o resto atrás do botão do canto.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { useAutoBankImport } from '@/hooks/use-auto-bank-import';
import { cn } from '@/lib/utils';
import { AccountMenu } from './AccountMenu';
import { OnboardingWizard } from './OnboardingWizard';

const TABS = [
  { to: '/', label: 'Agora' },
  { to: '/meses', label: 'Meses' },
  { to: '/extrato', label: 'Extrato' },
];

const initials = (name?: string | null) =>
  (name ?? '').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

export function Layout({ children }: { children: ReactNode }) {
  useAutoBankImport();
  const { profile } = useFinance();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);

  const tab = TABS.findIndex((t) => t.to === pathname);
  const place = tab < 0 ? TABS.length : tab;
  // de que lado a tela entra: pro lado da aba tocada
  const last = useRef({ place, dir: 1 });
  if (last.current.place !== place) last.current = { place, dir: place < last.current.place ? -1 : 1 };

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="mx-auto min-h-dvh w-full max-w-[504px] px-[22px] pb-[calc(130px+env(safe-area-inset-bottom))] pt-[max(18px,env(safe-area-inset-top))] text-[16px] font-medium leading-[1.4] lg:max-w-[1084px] lg:pb-20 lg:pt-[26px]">
      <OnboardingWizard />
      <header className="flex h-11 items-center justify-between">
        <Link to="/" className="text-[15px] font-bold">CaRe Wallet</Link>
        <button type="button" aria-label="Conta e ajustes" onClick={() => setMenu(true)}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-ink text-[14px] font-bold text-white transition-transform active:scale-95">
          {initials(profile?.name)}
        </button>
      </header>

      <main key={pathname} className="view lg:pt-6" style={{ '--dir': last.current.dir } as CSSProperties}>{children}</main>

      <nav aria-label="Telas"
        className="fixed bottom-[calc(22px+env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 rounded-[30px] bg-ink p-[5px] shadow-[0_14px_30px_-12px_rgba(28,22,20,.55)] lg:bottom-auto lg:top-[22px]">
        <span aria-hidden="true" className={cn('pill-thumb absolute inset-y-[5px] left-[5px] w-[100px] rounded-[25px] bg-white', tab < 0 && 'opacity-0')}
          style={{ transform: `translateX(${Math.max(0, tab) * 100}px)` }} />
        {TABS.map((t, i) => (
          <Link key={t.to} to={t.to} aria-current={i === tab ? 'page' : undefined}
            className={cn('relative flex h-12 w-[100px] items-center justify-center rounded-[25px] font-semibold transition-colors duration-200',
              i === tab ? 'text-ink' : 'text-[#D9CFC9] hover:text-white')}>
            {t.label}
          </Link>
        ))}
      </nav>

      <AccountMenu open={menu} onClose={() => setMenu(false)} />
    </div>
  );
}
