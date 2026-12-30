// Uma fatura por dentro: quanto, quando e as compras. Usada no cartão aberto e na tela Meses.
import { useMemo, useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { type InvoiceView, theirPart } from '@/core';
import type { Account } from '@/types';
import { formatDayMonthShort } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import { formatBRL } from '@/lib/money';
import { TxSheet } from '@/components/extrato/TxSheet';
import { Button } from '@/components/ui/button';
import { invoiceAmount } from './names';

const PREVIEW = 6;

function explain(v: InvoiceView): string {
  const due = formatDayMonthShort(v.dueISO); const closing = formatDayMonthShort(v.closingISO);
  if (v.phase === 'open') return `Fecha ${closing} e vence ${due}.`;
  if (v.phase === 'closed') return `Fechou ${closing} e vence ${due}.`;
  if (v.phase === 'late') return `Venceu ${due}.`;
  if (v.phase === 'paid') return `Paga. O vencimento é ${due}.`;
  return `Vence ${due}. São as parcelas e os fixos já conhecidos.`;
}

export function InvoiceDetail({ card, view }: { card: Account; view: InvoiceView }) {
  const { accounts, transactions, invoiceShare, otherPeople } = useFinance();
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const partOf = theirPart(accounts);
  /** a parcela que o banco ainda não listou abre pela última que ele listou */
  const txOf = (key: string) => byId.get(key.replace(/^parc:/, ''));
  const ownerOf = (key: string): string => {
    const t = txOf(key); const part = t && partOf(t);
    if (card.otherPersonId) return t && !part ? ', nosso' : '';
    return part && part.cents > 0 ? `, de ${otherPeople.find((p) => p.id === part.personId)?.name ?? 'outra pessoa'}` : '';
  };
  // no cartão que outra pessoa usa isso já está dito embaixo
  const theirs = card.otherPersonId ? [] : [...invoiceShare(card.id, view).byPerson].filter(([, cents]) => cents > 0)
    .map(([id, cents]) => `${formatBRL(cents)} de ${otherPeople.find((p) => p.id === id)?.name ?? 'outra pessoa'}`);
  const rows = [...view.rows].sort((a, b) => b.dateISO.localeCompare(a.dateISO));
  const pendingFixed = view.phase === 'open' ? view.projectedCents - view.postedCents : 0;
  const waiting = !!card.bank?.importFrom && (view.phase === 'closed' || view.phase === 'late');
  const undetailed = view.invoice?.bankTotalCents != null && Math.abs(view.invoice.bankTotalCents - view.postedCents) > 5;

  return (
    <div>
      <div className="font-display text-[36px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(invoiceAmount(view))}</div>
      <p className="text-[15px] text-muted-foreground">
        {explain(view)}
        {pendingFixed > 0 && ` Ainda devem entrar ${formatBRL(pendingFixed)} em fixos.`}
        {view.undetailedCents > 0 && ` ${formatBRL(view.undetailedCents)} são compras que já usaram o limite e o banco ainda não listou.`}
        {view.phase !== 'paid' && view.paidCents > 0 && ` Já foram pagos ${formatBRL(view.paidCents)} de ${formatBRL(view.totalCents)}.`}
        {waiting && ' O pagamento aparece aqui sozinho quando o banco registrar.'}
        {undetailed && ` O total é o cobrado pelo banco; as compras que ele detalhou somam ${formatBRL(view.postedCents)}.`}
        {theirs.length > 0 && ` Aqui dentro há ${theirs.join(' e ')}, fora dos seus gastos.`}
      </p>
      {rows.length > 0 && <p className="mt-2 text-[15px] text-muted-foreground">Toque numa compra para mudar a categoria ou dizer de quem é.</p>}
      <ul className="mt-3">
        {rows.length === 0 && <li className="py-3 text-muted-foreground">Nenhuma compra nesta fatura.</li>}
        {(all ? rows : rows.slice(0, PREVIEW)).map((r) => (
          <li key={r.key} className="border-b border-border">
            <button type="button" disabled={!txOf(r.key)} onClick={() => setOpenId(txOf(r.key)?.id ?? null)}
              className="flex w-full justify-between gap-4 py-3 text-left transition-colors active:bg-muted/70">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{merchantName(r.description)}</span>
                <span className="block text-[14px] text-muted-foreground">
                  {formatDayMonthShort(r.dateISO)}
                  {r.installmentOf && r.installmentOf > 1 ? `, ${r.installmentNo} de ${r.installmentOf}${r.projected ? ', prevista' : ''}` : r.projected ? ', fixo previsto' : r.type === 'fixo' ? ', fixo' : ''}{ownerOf(r.key)}
                </span>
              </span>
              <span className="shrink-0 font-semibold">{formatBRL(r.amountCents)}</span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > PREVIEW && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>
          {all ? 'Ver menos' : `Ver as ${rows.length} compras`}
        </Button>
      )}
      <TxSheet tx={(openId && byId.get(openId)) || null} onClose={() => setOpenId(null)} />
    </div>
  );
}
