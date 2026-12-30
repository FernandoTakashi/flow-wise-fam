// Uma fatura por dentro: quanto, quando e as compras. Usada no cartão aberto e na tela Meses.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { isOnce, theirPart, type InvoiceView } from '@/core';
import type { Account, Recurrence } from '@/types';
import { formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { AheadSheet } from '@/components/extrato/AheadSheet';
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
  const { accounts, transactions, recurrences, invoiceShare, otherPeople } = useFinance();
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [ahead, setAhead] = useState<Recurrence | null>(null);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const partOf = theirPart(accounts);
  /** a parcela que o banco ainda não listou abre pela última que ele listou */
  const txOf = (key: string) => byId.get(key.replace(/^parc:/, ''));
  /** gasto que a pessoa lançou antes do banco */
  const aheadOf = (key: string) => (key.startsWith('proj:') ? recurrences.find((r) => isOnce(r) && `proj:${r.id}` === key) : undefined);
  const ownerOf = (key: string): string => {
    const t = txOf(key); const part = t && partOf(t);
    if (card.otherPersonId) return t && !part ? ', nosso' : '';
    return part && part.cents > 0 ? `, de ${otherPeople.find((p) => p.id === part.personId)?.name ?? 'outra pessoa'}` : '';
  };
  // no cartão que outra pessoa usa isso já está dito embaixo
  const theirs = card.otherPersonId ? [] : [...invoiceShare(card.id, view).byPerson].filter(([, cents]) => cents > 0)
    .map(([id, cents]) => `${formatBRL(cents)} de ${otherPeople.find((p) => p.id === id)?.name ?? 'outra pessoa'}`);
  const rows = [...view.rows].sort((a, b) => b.dateISO.localeCompare(a.dateISO));
  // no Extrato só existe o que o banco registrou; o previsto continua aqui
  const listed = rows.filter((r) => !r.projected).length;
  const hidden = rows.slice(PREVIEW).filter((r) => r.projected);
  const shown = [...rows.slice(0, PREVIEW), ...(all ? hidden : [])];
  const pendingFixed = view.phase === 'open' ? view.projectedCents - view.postedCents : 0;
  const waiting = !!card.bank?.importFrom && (view.phase === 'closed' || view.phase === 'late');
  const undetailed = view.invoice?.bankTotalCents != null && Math.abs(view.invoice.bankTotalCents - view.postedCents) > 5;

  return (
    <div>
      <div className="font-display text-[36px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(invoiceAmount(view))}</div>
      <p className="text-[15px] text-muted-foreground">
        {explain(view)}
        {pendingFixed > 0 && ` Ainda devem entrar ${formatBRL(pendingFixed)} já previstos.`}
        {view.undetailedCents > 0 && ` ${formatBRL(view.undetailedCents)} são compras que já usaram o limite e o banco ainda não listou.`}
        {view.phase !== 'paid' && view.paidCents > 0 && ` Já foram pagos ${formatBRL(view.paidCents)} de ${formatBRL(view.totalCents)}.`}
        {waiting && ' O pagamento aparece aqui sozinho quando o banco registrar.'}
        {undetailed && ` O total é o cobrado pelo banco; as compras que ele detalhou somam ${formatBRL(view.postedCents)}.`}
        {theirs.length > 0 && ` Aqui dentro há ${theirs.join(' e ')}, fora dos seus gastos.`}
      </p>
      {rows.length > 0 && <p className="mt-2 text-[15px] text-muted-foreground">Toque numa compra para mudar o nome, a categoria ou dizer de quem é, inteira ou só uma parte.</p>}
      <ul className="mt-3">
        {rows.length === 0 && <li className="py-3 text-muted-foreground">Nenhuma compra nesta fatura.</li>}
        {shown.map((r) => (
          <li key={r.key} className="border-b border-border">
            <button type="button" disabled={!txOf(r.key) && !aheadOf(r.key)} onClick={() => { const a = aheadOf(r.key); if (a) setAhead(a); else setOpenId(txOf(r.key)?.id ?? null); }}
              className="flex w-full justify-between gap-4 py-3 text-left transition-colors active:bg-muted/70">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{r.name}</span>
                <span className="block text-[14px] text-muted-foreground">
                  {formatDayMonthShort(r.dateISO)}
                  {r.installmentOf && r.installmentOf > 1 ? `, ${r.installmentNo} de ${r.installmentOf}${r.projected ? ', prevista' : ''}` : r.projected ? (aheadOf(r.key) ? ', você lançou' : ', fixo previsto') : r.type === 'fixo' ? ', fixo' : ''}{ownerOf(r.key)}
                </span>
              </span>
              <span className="shrink-0 font-semibold">{formatBRL(r.amountCents)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2.5">
        {listed > 0 && (
          <Button asChild variant="secondary" size="sm">
            <Link to={`/extrato?conta=${card.id}&mes=${view.refYear}-${String(view.refMonth).padStart(2, '0')}`}>{listed > 1 ? `Ver as ${listed} compras no Extrato` : 'Ver no Extrato'}</Link>
          </Button>
        )}
        {hidden.length > 0 && <Button variant="secondary" size="sm" onClick={() => setAll((v) => !v)}>{all ? 'Esconder previstas' : `Ver mais ${hidden.length} prevista${hidden.length > 1 ? 's' : ''}`}</Button>}
      </div>
      <TxSheet tx={(openId && byId.get(openId)) || null} onClose={() => setOpenId(null)} />
      <AheadSheet item={ahead} onClose={() => setAhead(null)} />
    </div>
  );
}
