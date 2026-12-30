import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { MONTHS_PT } from '@/lib/dates';

/** Topo das telas que abrem pelo botão do canto. `month` mostra a troca de mês. */
export function PageHeader({ title, subtitle, action, month, back: home = '/' }: {
  title: string; subtitle?: string; action?: ReactNode; month?: boolean;
  /** pra onde voltar quando a tela foi aberta direto pelo endereço */
  back?: string;
}) {
  const navigate = useNavigate();
  const back = () => { if (window.history.state?.idx > 0) navigate(-1); else navigate(home); };
  return (
    <div className="mb-6 mt-3">
      <div className="flex items-center gap-1">
        <button type="button" onClick={back} aria-label="Voltar" className="-ml-3 flex h-11 w-11 items-center justify-center rounded-full hover:bg-muted">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <h1 className="min-w-0 flex-1 text-[30px] leading-tight lg:text-[34px]">{title}</h1>
        {action}
      </div>
      {subtitle && <p className="mt-1 text-[15px] text-muted-foreground">{subtitle}</p>}
      {month && <MonthSwitch />}
    </div>
  );
}

function MonthSwitch() {
  const { selectedMonth, setSelectedMonth } = useFinance();
  const { month, year } = selectedMonth;
  const shift = (dir: -1 | 1) => {
    const d = new Date(year, month + dir, 1);
    setSelectedMonth({ month: d.getMonth(), year: d.getFullYear() });
  };
  const arrow = 'flex h-11 w-11 items-center justify-center rounded-full bg-muted transition-transform active:scale-95';
  return (
    <div className="mt-3 flex items-center gap-2">
      <button type="button" onClick={() => shift(-1)} aria-label="Mês anterior" className={arrow}><ChevronLeft className="h-5 w-5" /></button>
      <span className="min-w-[152px] text-center font-semibold" aria-live="polite">
        {MONTHS_PT[month]} <span className="font-medium text-muted-foreground">{year}</span>
      </span>
      <button type="button" onClick={() => shift(1)} aria-label="Próximo mês" className={arrow}><ChevronRight className="h-5 w-5" /></button>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="py-12 text-center">
      <p className="font-display text-[20px] font-bold tracking-[-0.02em]">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-[34ch] text-muted-foreground">{hint}</p>}
    </div>
  );
}

export const PageLoading = () => <div className="mt-6 h-64 animate-pulse rounded-[20px] bg-muted" />;
