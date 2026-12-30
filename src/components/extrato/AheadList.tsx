// O que a pessoa lançou e o banco ainda não registrou, no alto do Extrato.
import { useFinance } from '@/contexts/FinanceContext';
import { bankKey } from '@/core';
import { useAccountTitle } from '@/hooks/use-options';
import { formatDayMonthShort, resolveInvoiceRef } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { matches } from '@/lib/statement';
import type { Recurrence } from '@/types';
import { Row } from '@/components/Row';

export function AheadList({ mes, side, accountId, categoryId, query, onOpen }: {
  /** os mesmos filtros do Extrato; vazio = sem filtro */
  mes: string; side: string; accountId: string; categoryId: string; query: string; onOpen: (r: Recurrence) => void;
}) {
  const { aheadEntries, accounts, categoryName, today } = useFinance();
  const accountTitle = useAccountTitle();
  const list = aheadEntries().filter((r) => {
    const account = accounts.find((a) => a.id === r.accountId);
    const card = account?.kind === 'card';
    if (accountId && r.accountId !== accountId) return false;
    if (side && (side === 'cartao') !== card) return false;
    if (categoryId && r.categoryId !== categoryId) return false;
    if (mes) {
      const ref = card ? resolveInvoiceRef(r.startDate, account.closingDay ?? 1, account.dueDay ?? account.closingDay ?? 1) : null;
      if ((ref ? `${ref.refYear}-${String(ref.refMonth).padStart(2, '0')}` : r.startDate.slice(0, 7)) !== mes) return false;
    }
    return matches(query, [r.description, accountTitle(r.accountId), r.categoryId ? categoryName(r.categoryId) : ''], r.amountCents);
  });
  if (list.length === 0) return null;
  return (
    <section>
      <h2 className="pb-1.5 pt-5 font-sans text-[16px] font-bold tracking-normal">Ainda não chegou do banco</h2>
      {list.map((r) => {
        const account = accounts.find((a) => a.id === r.accountId);
        const bank = account ? bankKey(account) : 'outro';
        return (
          <Row key={r.id} bank={bank === 'outro' ? undefined : bank} card={account?.kind === 'card'} name={r.description} tone="soft"
            sub={`${r.startDate < today ? 'era para' : 'para'} ${formatDayMonthShort(r.startDate)}, ${accountTitle(r.accountId)}`} value={formatBRL(r.amountCents)} onClick={() => onOpen(r)} />
        );
      })}
    </section>
  );
}
