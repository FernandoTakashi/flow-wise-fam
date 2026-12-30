// Opções com desenho pros seletores: contas, cartões, categorias e pessoas.
import { CircleDashed, Plus, UserPlus, Users } from 'lucide-react';
import { Badge } from '@/components/Row';
import type { Option } from '@/components/Picker';
import { accountTitle } from '@/components/bank/names';
import { useFinance } from '@/contexts/FinanceContext';
import { bankKey, otherWho, WHO_JOINT, WHO_NONE } from '@/core';
import { categoryIcon } from './use-category-icon';
import type { Account, CategoryKind } from '@/types';

/** nome da conta como a pessoa a conhece: "Itaú de Ana", "Nubank Platinum" */
export function useAccountTitle(): (id?: string | null) => string {
  const { accounts, memberName } = useFinance();
  return (id) => {
    const a = accounts.find((x) => x.id === id);
    return a ? accountTitle(a, memberName) : '';
  };
}

export function useAccountOption(): (a: Account) => Option {
  const { memberName } = useFinance();
  return (a) => {
    const bank = bankKey(a); const card = a.kind === 'card';
    const label = accountTitle(a, memberName);
    return {
      value: a.id, label, group: card ? 'Cartões de crédito' : 'Contas',
      hint: [card && a.bank?.ownerId && `de ${memberName(a.bank.ownerId).split(' ')[0]}`, a.bank?.number && `final ${a.bank.number}`].filter(Boolean).join(', ') || undefined,
      icon: <Badge bank={bank === 'outro' ? undefined : bank} name={label} card={card} />,
    };
  };
}

/** escolher isto abre o formulário de categoria nova */
export const NEW_CATEGORY = 'nova';
export const newCategoryOption: Option = { value: NEW_CATEGORY, label: 'Criar outra', icon: <Plus className="h-6 w-6" /> };

export function useCategoryOptions(kind: CategoryKind, empty = 'Sem categoria', emptyValue = ''): Option[] {
  const { activeCategories } = useFinance();
  return [
    { value: emptyValue, label: empty, icon: <CircleDashed className="h-6 w-6" /> },
    ...activeCategories.filter((c) => c.kind === kind).map((c) => {
      const Icon = categoryIcon(c);
      return { value: c.id, label: c.name, icon: <Icon className="h-6 w-6" /> };
    }),
  ];
}

/**
 * "Quem gastou": sem escolha, vale o dono da conta ou do cartão. "Sem definição" só
 * existe quando alguma conta não tem dono (não veio de um banco conectado).
 */
export function useWhoOptions(withJoint = true, accountId?: string): Option[] {
  const { members, accounts } = useFinance();
  const list = accountId ? accounts.filter((a) => a.id === accountId) : accounts.filter((a) => !a.archived);
  const owner = accountId ? list[0]?.bank?.ownerId : null;
  const thing = list[0]?.kind === 'card' ? 'Titular do cartão' : 'Titular da conta';
  return [
    ...members.map((m) => {
      const label = (m.profile?.name ?? '—').split(' ')[0];
      return { value: m.userId, label, hint: owner === m.userId ? thing : undefined, icon: <Badge name={label} /> };
    }),
    ...(withJoint && members.length > 1 ? [{
      value: WHO_JOINT, label: 'Os dois', icon: <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted"><Users className="h-5 w-5" /></span>,
    }] : []),
    ...(list.some((a) => !a.bank?.ownerId) ? [{ value: WHO_NONE, label: 'Sem definição', icon: <Badge name="?" /> }] : []),
  ];
}

/** escolher isto abre o campo pra dizer o nome */
export const NEW_PERSON = 'other:new';

/** Gente de fora da carteira, pra juntar às opções de "Quem gastou". */
export function useOtherOptions({ withNew = false, keep }: { withNew?: boolean; /** pessoa já escolhida: aparece mesmo com a conta encerrada */ keep?: string | null } = {}): Option[] {
  const { otherPeople } = useFinance();
  const group = 'De fora da carteira';
  return [
    ...otherPeople.filter((p) => !p.archived || p.id === keep).map((p) => ({ value: otherWho(p.id), label: p.name, group, icon: <Badge name={p.name} /> })),
    ...(withNew ? [{
      value: NEW_PERSON, label: 'Outra pessoa', hint: 'O dinheiro não é de quem usa este app', group,
      icon: <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted"><UserPlus className="h-5 w-5" /></span>,
    }] : []),
  ];
}
