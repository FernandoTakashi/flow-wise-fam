import { useFinance } from '@/contexts/FinanceContext';
import { WHO_JOINT, WHO_NONE } from '@/core';

/** Opções de "quem gastou": membros, os dois juntos e sem definição. */
export function useWhoOptions(withJoint = true): { value: string; label: string }[] {
  const { members } = useFinance();
  return [
    ...members.map((m) => ({ value: m.userId, label: (m.profile?.name ?? '—').split(' ')[0] })),
    ...(withJoint && members.length > 1 ? [{ value: WHO_JOINT, label: 'Em conjunto' }] : []),
    { value: WHO_NONE, label: 'Sem definição' },
  ];
}
