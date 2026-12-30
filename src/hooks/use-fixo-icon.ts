import { useFinance } from '@/contexts/FinanceContext';
import { FALLBACK_ICON, iconFor } from '@/lib/icons';
import type { Recurrence } from '@/types';

export type FixoLike = Pick<Recurrence, 'description' | 'icon' | 'kind' | 'categoryId'>;

/** O desenho de uma conta fixa: o escolhido, senão pelo nome ou pela categoria. */
export function useFixoIcon() {
  const { categoryName } = useFinance();
  return (r: FixoLike) => iconFor(r.description, r.icon, r.categoryId ? categoryName(r.categoryId) : '')?.Icon ?? FALLBACK_ICON[r.kind];
}
