import { useFinance } from '@/contexts/FinanceContext';
import { chosenIcon, FALLBACK_ICON, iconFor } from '@/lib/icons';
import type { Recurrence } from '@/types';

export type FixoLike = Pick<Recurrence, 'description' | 'icon' | 'kind' | 'categoryId'>;

/** O desenho de uma conta fixa: o escolhido, senão pelo nome ou pela categoria. */
export function useFixoIcon() {
  const { categories } = useFinance();
  return (r: FixoLike) => {
    const c = categories.find((x) => x.id === r.categoryId);
    return (iconFor(r.description, r.icon) ?? (c && iconFor(c.name, chosenIcon(c.icon))))?.Icon ?? FALLBACK_ICON[r.kind];
  };
}
