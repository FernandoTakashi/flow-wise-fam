// O que já está comprometido nos cartões, mês a mês pelo vencimento.
import { useMemo } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, bankKey } from '@/core';
import { formatDayMonthShort, isoParts, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { BankLogo } from './BankLogo';
import { invoiceAmount, PHASE_LABEL } from './phase';

export function UpcomingInvoices() {
  const { cards, invoiceView, today } = useFinance();
  const months = useMemo(() => {
    const { y, m } = isoParts(today);
    const items = cards.flatMap((card) => Array.from({ length: 15 }, (_, i) => new Date(y, m - 2 + i, 1))
      .map((d) => ({ card, v: invoiceView(card.id, d.getMonth(), d.getFullYear()) }))
      // fixo sozinho não abre mês novo: senão a lista não teria fim
      .filter(({ v }) => v.phase !== 'paid' && (v.phase === 'upcoming' ? v.postedCents : v.dueCents) > 0));
    items.sort((a, b) => a.v.dueISO.localeCompare(b.v.dueISO));
    const by = new Map<string, typeof items>();
    for (const it of items) by.set(it.v.dueISO.slice(0, 7), [...(by.get(it.v.dueISO.slice(0, 7)) ?? []), it]);
    return [...by];
  }, [cards, invoiceView, today]);

  if (months.length === 0) return null;
  return (
    <section>
      <h2 className="font-display text-[21px] font-bold leading-tight tracking-[-0.02em]">Próximos vencimentos</h2>
      <p className="mb-1 text-[14px] text-muted-foreground">Os meses à frente somam só parcelas e fixos já conhecidos.</p>
      {months.map(([key, items]) => (
        <div key={key} className="pt-4">
          <div className="flex justify-between border-b border-border pb-2 font-bold">
            <h3 className="font-sans text-[15px] tracking-normal">{MONTHS_PT[Number(key.slice(5)) - 1]}</h3>
            <span className="tabular-nums">{formatBRL(items.reduce((s, x) => s + invoiceAmount(x.v), 0))}</span>
          </div>
          {items.map(({ card, v }) => (
            <div key={card.id} className="flex items-center gap-3 py-2.5">
              <span data-bank={bankKey(card)} className="bank-tone h-9 w-9 shrink-0 rounded-[11px] p-[3px]"><BankLogo bank={bankKey(card)} /></span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-[15px] font-semibold">{accountLabel(card)}</span>
                <span className="block text-[14px] text-muted-foreground">vence {formatDayMonthShort(v.dueISO)}, {PHASE_LABEL[v.phase]}</span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatBRL(invoiceAmount(v))}</span>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
