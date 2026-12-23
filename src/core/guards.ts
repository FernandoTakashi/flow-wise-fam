import type { PeriodLock } from '@/types';

export function isPeriodLocked(periodLocks: PeriodLock[], month: number, year: number): boolean {
  return periodLocks.some((l) => l.refMonth === month + 1 && l.refYear === year);
}
