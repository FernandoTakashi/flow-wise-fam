// O que dá para fazer agora. Cada dica leva direto ao lugar onde se resolve.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Check, Gauge, PiggyBank, Receipt, Repeat, Store, Tag, TrendingUp, type LucideIcon } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import type { Advice, AdviceKind } from '@/core';
import { CategorySheet, type CategoryRef } from '@/components/CategorySheet';
import { useCategoryIcon } from '@/hooks/use-category-icon';
import { NavRow } from '@/components/ListRow';
import { isoParts } from '@/lib/dates';
import { iconFor } from '@/lib/icons';

const ICON: Record<AdviceKind, LucideIcon> = {
  next: CalendarClock, bills: Receipt, pace: Gauge, category: Tag, place: Store, subscriptions: Repeat, raise: TrendingUp, save: PiggyBank, saved: Check,
};

export function AdviceList({ list, onSave }: { list: Advice[]; onSave: () => void }) {
  const { today, setSelectedMonth } = useFinance();
  const navigate = useNavigate();
  const iconOf = useCategoryIcon();
  const [category, setCategory] = useState<CategoryRef | null>(null);
  const { y, m } = isoParts(today);

  const open = (a: Advice) => {
    if (a.category) setCategory(a.category);
    else if (a.kind === 'save') onSave();
    else if (a.kind === 'saved') navigate('/investimentos');
    else if (a.kind === 'place') navigate(`/extrato?mes=${y}-${String(m + 1).padStart(2, '0')}&tipo=saida&busca=${encodeURIComponent(a.place ?? '')}`);
    else if (a.kind === 'next') {
      const at = new Date(y, m + 1, 1);
      setSelectedMonth({ month: at.getMonth(), year: at.getFullYear() });
      navigate('/orcamento');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else navigate(a.kind === 'pace' ? '/orcamento' : '/fixos');
  };

  return (
    <>
      {list.map((a) => (
        <NavRow key={a.key} wrap Icon={(a.category && a.kind === 'category' && iconOf(a.category.id)) || (a.place && iconFor(a.place)?.Icon) || ICON[a.kind]}
          label={a.title} hint={a.text} onClick={() => open(a)} />
      ))}
      <CategorySheet category={category} month={m} year={y} onClose={() => setCategory(null)} />
    </>
  );
}
