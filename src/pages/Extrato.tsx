// Tudo que se mexeu, conta e cartão juntos, do mais novo pro mais antigo.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreditCard, Landmark, LayoutGrid, SlidersHorizontal } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, allTheirs, bankKey, isCancelled, personOfWho, theirPart, txName, whoOf } from '@/core';
import { AheadSheet } from '@/components/extrato/AheadSheet';
import { AheadList } from '@/components/extrato/AheadList';
import { SourceStrip } from '@/components/extrato/SourceStrip';
import { accountTitle } from '@/components/bank/names';
import { RowSelect } from '@/components/Picker';
import { TxSheet } from '@/components/extrato/TxSheet';
import { EmptyState, PageLoading } from '@/components/PageHeader';
import { Row } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCategoryOptions, useOtherOptions, useWhoOptions } from '@/hooks/use-options';
import { MONTHS_PT } from '@/lib/dates';
import { cardIdsOf, dayTitle, flowOf, flowTotals, isStatementRow, matches, toCsv } from '@/lib/statement';
import { merchantName } from '@/lib/merchant';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Recurrence, Transaction } from '@/types';

const PAGE = 60;
const NO_CATEGORY = 'sem';
const FILTERS = ['mes', 'tipo', 'conta', 'categoria', 'quem'] as const;
type Filter = typeof FILTERS[number];

export default function Extrato() {
  const {
    loading, today, transactions, accounts, otherPeople, categoryName, memberName,
  } = useFinance();
  const whoOptions = [...useWhoOptions(), ...useOtherOptions()];
  const [params, setParams] = useSearchParams();
  const get = (k: Filter) => params.get(k) ?? '';
  const mes = get('mes'); const tipo = get('tipo'); const conta = get('conta'); const categoria = get('categoria'); const quem = get('quem');
  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
    setParams(next, { replace: true });
  };
  const active = FILTERS.filter((k) => get(k)).length;

  const [text, setText] = useState(params.get('busca') ?? '');
  const query = useDeferredValue(text);
  const [filtering, setFiltering] = useState(false);
  const categories = useCategoryOptions(tipo === 'entrada' ? 'income' : 'expense', 'Sem categoria', NO_CATEGORY);
  const [openId, setOpenId] = useState<string | null>(params.get('lancamento'));
  const [limit, setLimit] = useState(PAGE);
  const [ahead, setAhead] = useState<Recurrence | 'novo' | null>(null);

  const cardIds = useMemo(() => cardIdsOf(accounts), [accounts]);
  const accountOf = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const who = useMemo(() => whoOf(accounts), [accounts]);
  const part = useMemo(() => theirPart(accounts), [accounts]);
  const theirsOnly = useMemo(() => allTheirs(accounts), [accounts]);
  const personName = useCallback((id?: string | null) => otherPeople.find((p) => p.id === id)?.name ?? '', [otherPeople]);
  // com uma conta ou cartão escolhido, o lado vem dele
  const where = conta ? (cardIds.has(conta) ? 'cartao' : 'conta') : params.get('onde') ?? '';

  const rows = useMemo(() => {
    const [refYear, refMonth] = mes.split('-').map(Number);
    return transactions.filter((t) => {
      if (!isStatementRow(t, cardIds, conta)) return false;
      // o que ainda vai acontecer só aparece quando o mês dele foi pedido
      if (mes ? t.refMonth !== refMonth || t.refYear !== refYear : t.date > today) return false;
      if (where && (where === 'cartao') !== cardIds.has(t.accountId)) return false;
      if (conta && t.accountId !== conta) return false;
      const flow = flowOf(t, cardIds);
      if (tipo === 'entrada' && flow !== 'in') return false;
      if (tipo === 'saida' && flow !== 'out' && flow !== 'refund') return false;
      // o que é todo de outra pessoa não tem categoria nossa
      const category = theirsOnly(t) ? null : t.categoryId ?? NO_CATEGORY;
      if (categoria && category !== categoria) return false;
      const theirs = part(t);
      if (quem && (flow === 'move' || (personOfWho(quem) ? theirs?.personId !== personOfWho(quem) : who(t) !== quem))) return false;
      const account = accountOf.get(t.accountId);
      return matches(query, [t.description ?? '', merchantName(t.description), txName(t), account ? accountLabel(account) : '', category && category !== NO_CATEGORY ? categoryName(category) : '', personName(theirs?.personId)], t.amountCents);
    }).sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, cardIds, accountOf, today, mes, tipo, where, conta, categoria, quem, who, part, theirsOnly, personName, query, categoryName]);

  // dinheiro de outra pessoa não é renda nem gasto; vendo só o dela, a soma é a dela
  const outside = personOfWho(quem);
  const totals = useMemo(() => flowTotals(rows, accounts, outside), [rows, accounts, outside]);

  useEffect(() => { setLimit(PAGE); }, [mes, tipo, where, conta, categoria, quem, query]);
  const more = useRef<HTMLDivElement>(null);
  const hasMore = rows.length > limit;
  useEffect(() => {
    if (!more.current || !hasMore) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((n) => n + PAGE); }, { rootMargin: '900px' });
    io.observe(more.current);
    return () => io.disconnect();
  }, [hasMore, limit]);

  const days = useMemo(() => {
    const out: { iso: string; items: Transaction[] }[] = [];
    for (const t of rows.slice(0, limit)) {
      const last = out[out.length - 1];
      if (last?.iso === t.date) last.items.push(t); else out.push({ iso: t.date, items: [t] });
    }
    return out;
  }, [rows, limit]);

  const monthOptions = useMemo(() => {
    const keys = [...new Set(transactions.map((t) => `${t.refYear}-${String(t.refMonth).padStart(2, '0')}`))].sort().reverse();
    return keys.map((k) => ({ value: k, label: `${MONTHS_PT[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}` }));
  }, [transactions]);

  if (loading) return <PageLoading />;

  const describe = (t: Transaction) => {
    const account = accountOf.get(t.accountId);
    const name = account ? accountTitle(account, memberName) : '';
    const flow = flowOf(t, cardIds);
    if (t.investMove) return `${name}, ${t.transferCredit ? 'resgate' : 'guardado'}`;
    if (flow === 'move') {
      const peer = accountOf.get(transactions.find((p) => p.id === t.transferPeerId)?.accountId ?? '');
      if (!peer) return /fatura/i.test(t.description ?? '') ? name : `${name}, entre contas`;
      return peer.kind === 'card' ? `${name}, paga a fatura ${accountLabel(peer)}` : `${name} para ${accountTitle(peer, memberName)}`;
    }
    const theirs = part(t);
    if (theirs && theirs.cents > 0) return `${theirs.cents < t.amountCents ? `${formatBRL(theirs.cents)} de` : 'De'} ${personName(theirs.personId) || 'outra pessoa'}, ${name}`;
    if (t.refundOf) return `${name}, devolução`;
    if (isCancelled(t)) return `${name}, compra cancelada`;
    if (t.refundedCents) return `${name}, ${formatBRL(t.refundedCents)} devolvidos`;
    if (flow === 'refund') return `${name}, abate a fatura`;
    if (flow === 'in') return name;
    return `${name}, ${account?.kind === 'card' ? 'crédito' : 'débito'}`;
  };

  const download = () => {
    const csv = toCsv(['Data', 'Mês', 'Nome', 'No banco', 'Categoria', 'Conta', 'Quem', 'Valor'], rows.map((t) => {
      const account = accountOf.get(t.accountId); const flow = flowOf(t, cardIds);
      return [
        t.date, `${String(t.refMonth).padStart(2, '0')}/${t.refYear}`, txName(t), t.description ?? '', t.categoryId && !theirsOnly(t) ? categoryName(t.categoryId) : '',
        account ? accountLabel(account) : '', flow === 'move' ? '' : whoOptions.find((o) => o.value === who(t))?.label ?? '',
        ((flow === 'out' || (flow === 'move' && !t.transferCredit) ? -t.amountCents : t.amountCents) / 100).toFixed(2).replace('.', ','),
      ];
    }));
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `extrato${mes ? `-${mes}` : ''}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const chips = [{ v: '', label: 'Tudo' }, { v: 'conta', label: 'Contas', Icon: Landmark }, { v: 'cartao', label: 'Cartões', Icon: CreditCard }];
  const summary = [totals.out !== 0 && `saiu ${formatBRL(totals.out)}`, totals.in !== 0 && `entrou ${formatBRL(totals.in)}`].filter(Boolean).join(', ');
  const labels = [
    mes && monthOptions.find((o) => o.value === mes)?.label, tipo && (tipo === 'entrada' ? 'Entradas' : 'Saídas'),
    conta && accountOf.get(conta) && accountTitle(accountOf.get(conta)!, memberName),
    categoria && (categoria === NO_CATEGORY ? 'Sem categoria' : categoryName(categoria)), quem && whoOptions.find((o) => o.value === quem)?.label,
  ].filter(Boolean).join(', ');

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <div className="mt-3 flex items-center justify-between gap-3">
        <h1 className="text-[34px] leading-tight">Extrato</h1>
        <Button size="sm" variant="secondary" onClick={() => setAhead('novo')}>Lançar antes</Button>
      </div>
      <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Buscar loja, pessoa ou valor" aria-label="Buscar no extrato"
        className="mb-3 mt-3.5 rounded-[16px]" />
      <div className="flex gap-1 min-[380px]:gap-1.5">
        {chips.map((c) => (
          <button key={c.v} type="button" aria-pressed={where === c.v} onClick={() => set({ onde: c.v, conta: '' })}
            className={cn('flex h-11 items-center gap-1.5 rounded-full px-3 min-[380px]:px-3.5 font-semibold transition-colors', where === c.v ? 'bg-ink text-white' : 'bg-muted')}>
            {c.Icon && <c.Icon aria-hidden="true" className="h-[18px] w-[18px]" />}{c.label}
          </button>
        ))}
        <button type="button" onClick={() => setFiltering(true)} aria-label={active ? `Filtros, ${active} em uso` : 'Filtros'}
          className={cn('relative ml-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full', active ? 'bg-ink text-white' : 'bg-muted')}>
          <SlidersHorizontal className="h-5 w-5" />
        </button>
      </div>
      {where && <SourceStrip kind={where === 'cartao' ? 'card' : 'account'} value={conta} onPick={(id) => set({ conta: id, onde: where })} />}
      {(active > 0 || query.trim()) && (
        <div className="mt-4 flex items-start justify-between gap-4">
          <p className="text-[15px]">
            {labels && <span className="block font-semibold">{labels}</span>}
            <span className="text-muted-foreground">{rows.length} {rows.length === 1 ? 'lançamento' : 'lançamentos'}{summary && `, ${summary}`}</span>
          </p>
          {active > 0 && <button type="button" onClick={() => set({ mes: '', tipo: '', conta: '', categoria: '', quem: '' })} className="-my-2.5 h-11 shrink-0 text-[15px] font-semibold underline underline-offset-4">Limpar</button>}
        </div>
      )}

      {tipo !== 'entrada' && !quem && <AheadList mes={mes} side={where} accountId={conta} categoryId={categoria} query={query} onOpen={setAhead} />}
      {rows.length === 0 && <EmptyState title="Nada por aqui" hint={active || query ? 'Tente outra busca ou limpe os filtros.' : 'O que passar pelo banco aparece aqui sozinho.'} />}
      {days.map(({ iso, items }) => (
        <section key={iso}>
          <h2 className="sticky top-0 z-10 bg-background pb-1.5 pt-5 font-sans text-[16px] font-bold tracking-normal">{dayTitle(iso, today)}</h2>
          {items.map((t) => {
            const flow = flowOf(t, cardIds);
            const cancelled = isCancelled(t);
            const notOurs = theirsOnly(t);
            const account = accountOf.get(t.accountId);
            const bank = account ? bankKey(account) : 'outro';
            const parts = t.installmentOf && t.installmentOf > 1 ? `, ${t.installmentNo} de ${t.installmentOf}` : '';
            return (
              <Row key={t.id} bank={bank === 'outro' ? undefined : bank} card={account?.kind === 'card'} name={txName(t)} sub={`${describe(t)}${parts}`}
                extra={t.categoryId && !notOurs && <span className="hidden w-[150px] shrink-0 truncate text-[15px] text-muted-foreground lg:block">{categoryName(t.categoryId)}</span>}
                tone={flow === 'move' || cancelled || notOurs ? 'soft' : flow === 'in' || flow === 'refund' ? 'in' : undefined}
                value={<span className={cn(cancelled && 'line-through')}>{flow === 'in' || flow === 'refund' ? '+ ' : ''}{formatBRL(t.amountCents)}</span>} onClick={() => setOpenId(t.id)} />
            );
          })}
        </section>
      ))}
      {hasMore && <div ref={more} className="h-20" />}

      <TxSheet tx={transactions.find((t) => t.id === openId) ?? null} onClose={() => { setOpenId(null); if (params.has('lancamento')) set({ lancamento: '' }); }} />

      <AheadSheet item={ahead} accountId={conta} onClose={() => setAhead(null)} />
      <Sheet open={filtering} onClose={() => setFiltering(false)} title="Filtrar">
        <RowSelect label="Mês" value={mes} onChange={(v) => set({ mes: v })} options={[{ value: '', label: 'Todos' }, ...monthOptions]} />
        <RowSelect label="Tipo" value={tipo} onChange={(v) => set({ tipo: v, categoria: '' })}
          options={[{ value: '', label: 'Tudo' }, { value: 'saida', label: 'Saídas' }, { value: 'entrada', label: 'Entradas' }]} />
        <RowSelect grid label="Categoria" value={categoria} onChange={(v) => set({ categoria: v })} options={[{ value: '', label: 'Todas', icon: <LayoutGrid className="h-6 w-6" /> }, ...categories]} />
        <RowSelect label="Quem gastou" value={quem} onChange={(v) => set({ quem: v })} options={[{ value: '', label: 'Todos' }, ...whoOptions]} />
        <p className="mt-3 text-[14px] text-muted-foreground">Compra no cartão conta no mês da fatura.</p>
        <div className="mt-5 grid gap-2.5">
          <Button onClick={() => setFiltering(false)}>Ver {rows.length} {rows.length === 1 ? 'lançamento' : 'lançamentos'}</Button>
          <Button variant="secondary" onClick={download} disabled={rows.length === 0}>Baixar planilha</Button>
        </div>
      </Sheet>
    </div>
  );
}
