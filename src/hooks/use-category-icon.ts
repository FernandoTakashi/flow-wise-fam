import { Tag, type LucideIcon } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { iconFor } from '@/lib/icons';
import type { Category } from '@/types';

type IconCategory = Pick<Category, 'name' | 'icon'>;

/** O desenho de uma categoria: o escolhido, senão pelo nome. */
export const categoryIcon = (c?: IconCategory | null): LucideIcon => (c && iconFor(c.name, c.icon)?.Icon) || Tag;

export function useCategoryIcon(): (id?: string | null) => LucideIcon {
  const { categories } = useFinance();
  return (id) => categoryIcon(categories.find((c) => c.id === id));
}
