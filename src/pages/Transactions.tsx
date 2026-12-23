import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { monthTxForList, whoOf, whoPatch, WHO_NONE } from '@/core';
import { WhoPicker } from '@/components/WhoPicker';
import { useWhoOptions } from '@/hooks/use-who-options';
import { PageHeader, EmptyState } from '@/components/PageHeader';
import { OnboardingTip } from '@/components/OnboardingTip';
import { MoneyInput } from '@/components/MoneyInput';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { formatBRL, splitInstallments } from '@/lib/money';
import { formatDayMonth, isoParts, MONTHS_PT, resolveInvoiceRef } from '@/lib/dates';
import { cn, SHEET_DIALOG_CLASS } from '@/lib/utils';
import type { Transaction } from '@/types';
import { Plus, Pencil, Trash2, ArrowLeftRight, ArrowRightLeft, AlertTriangle, Lock, Search, Landmark } from 'lucide-react';

type Kind = 'income' | 'expense';

interface FormState {
  kind: Kind;
  accountId: string;
  amountCents: number;
  dateISO: string;
  refMonth: number;
  refYear: number;
  refAuto: boolean;
  categoryId: string;
  /** quem gastou: id do membro, WHO_JOINT ou WHO_NONE (padrão — o banco não diz) */
  who: string;
  description: string;
  installments: string;
  installmentStart: string;
  /** Orçamento 50/30/20: '' = usa o padrão da categoria. */
  budgetGroup: '' | 'necessidade' | 'desejo';
}

const emptyForm = (dateISO: string): FormState => {
  const { y, m } = isoParts(dateISO);
  return {
    kind: 'expense', accountId: '', amountCents: 0, dateISO,
    refMonth: m + 1, refYear: y, refAuto: true,
    categoryId: '', who: WHO_NONE, description: '', installments: '1', installmentStart: '1',
    budgetGroup: '',
  };
};

const COLS = 'grid-cols-[minmax(0,1fr)_78px_132px_124px_104px_122px_72px]';

export default function Transactions({ kind = 'expense', embedded = false }: { kind?: Kind; embedded?: boolean }) {
  const {
    loading, selectedMonth, today, transactions, accounts, spendingAccounts, cards, activeCategories,
    members, userId, accountName, categoryName, memberName, isPeriodLocked, wouldOverdraw, wouldExceedLimit,
    addTransaction, updateTransaction, deleteTransaction, createTransfer,
  } = useFinance();
  const { toast } = useToast();
  const { month, year } = selectedMonth;
  const locked = isPeriodLocked(month, year);
  const isIncome = kind === 'income';
  const whoOptions = useWhoOptions(!isIncome);
  const mes = MONTHS_PT[month];

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(() => ({ ...emptyForm(today), kind }));
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filterAccountId, setFilterAccountId] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterMemberId, setFilterMemberId] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();

  const [showTransfer, setShowTransfer] = useState(false);
  const [transferForm, setTransferForm] = useState(() => ({
    fromAccountId: '', toAccountId: '', amountCents: 0, dateISO: today, description: '', memberId: '',
  }));
  const [transferBusy, setTransferBusy] = useState(false);

  // Empate na mesma data: mantém a ordem em que foram lançados (o back já manda
  // nessa ordem — ver snapshot.ts), não reordena por outro critério. O comparador
  // precisa devolver 0 no empate pro sort (estável) preservar essa ordem.
  // Compra no cartão aparece no mês da compra; parcelas seguintes, no mês da
  // fatura (ver listMonthOf em src/core/transactions.ts).
  const monthTx = useMemo(
    () => monthTxForList(transactions, accounts, month, year)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    [transactions, accounts, month, year],
  );
  // transferência (pagamento de fatura ou entre contas) gera duas transações
  // ligadas (origem débito + destino crédito). Mostra só a perna de origem,
  // senão o mesmo movimento aparece duas vezes na lista (saldo nunca duplicou,
  // só a exibição).
  const kindTx = useMemo(() => monthTx.filter((t) => {
    if (isIncome) return t.kind === 'income';
    if (t.kind === 'income') return false;
    if (t.kind === 'transfer' && t.transferCredit) return false;
    return true;
  }), [monthTx, isIncome]);
  // a perna exibida (origem) de uma transferência nunca tem cardInvoiceId — só a
  // perna de destino tem (quando é pagamento de fatura, no cartão). Olha a perna
  // ligada pra saber se é fatura ou uma transferência genérica entre contas.
  const transferPeer = (t: Transaction) => transactions.find((p) => p.id === t.transferPeerId);
  const isInvoicePayment = (t: Transaction) => !!transferPeer(t)?.cardInvoiceId;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return kindTx.filter((t) => {
      if (filterAccountId && t.accountId !== filterAccountId) return false;
      if (filterCategoryId && t.categoryId !== filterCategoryId) return false;
      if (filterMemberId && whoOf(t) !== filterMemberId) return false;
      if (!q) return true;
      return (t.description ?? '').toLowerCase().includes(q)
        || accountName(t.accountId).toLowerCase().includes(q)
        || categoryName(t.categoryId).toLowerCase().includes(q)
        || formatBRL(t.amountCents).toLowerCase().includes(q);
    });
  }, [kindTx, search, filterAccountId, filterCategoryId, filterMemberId, accountName, categoryName]);

  const totals = useMemo(() => {
    let income = 0; let expense = 0;
    for (const t of monthTx) {
      if (t.status !== 'cleared') continue;
      if (t.kind === 'income') income += t.amountCents;
      else if (t.kind === 'expense') expense += t.amountCents;
    }
    return { income, expense, net: income - expense };
  }, [monthTx]);

  // Abre o formulário direto quando vem do botão "Lançar" da tab bar mobile
  // (/lancamentos?new=1). O próprio efeito remove o parâmetro assim que abre,
  // então clicar de novo (já na tela) volta a disparar — sem precisar de um
  // ref "já abri uma vez" (que travava aberturas seguintes pra sempre).
  useEffect(() => {
    if (searchParams.get('new') !== '1') return;
    if (!locked) {
      setForm({
        ...emptyForm(today), kind,
        accountId: spendingAccounts[0]?.id ?? accounts[0]?.id ?? '',
      });
      setEditing(null);
      setShowForm(true);
    }
    searchParams.delete('new');
    setSearchParams(searchParams, { replace: true });
  }, [searchParams, setSearchParams, locked, today, kind, spendingAccounts, accounts]);

  if (loading) return <div className="h-64 animate-pulse rounded-[16px] bg-muted" />;

  const selectedAccount = accounts.find((a) => a.id === form.accountId);
  const isCard = selectedAccount?.kind === 'card';
  const nInst = isCard ? Math.max(1, parseInt(form.installments, 10) || 1) : 1;
  const categoriesForKind = activeCategories.filter((c) => c.kind === form.kind);
  const cardRef = isCard && selectedAccount ? resolveInvoiceRef(form.dateISO, selectedAccount.closingDay ?? 1) : null;
  const overdrawWarn = !editing && form.kind === 'expense' && !isCard && form.accountId && form.amountCents > 0
    && wouldOverdraw(form.accountId, form.amountCents);
  const limitWarn = !editing && form.kind === 'expense' && isCard && form.accountId && form.amountCents > 0
    && wouldExceedLimit(form.accountId, form.amountCents);

  const resetForm = () => { setForm({ ...emptyForm(today), kind }); setEditing(null); setShowForm(false); };
  const openNew = () => {
    setForm({ ...emptyForm(today), kind, accountId: spendingAccounts[0]?.id ?? accounts[0]?.id ?? '' });
    setEditing(null); setShowForm(true);
  };
  const openEdit = (t: Transaction) => {
    setEditing(t);
    setForm({
      kind: t.kind === 'income' ? 'income' : 'expense', accountId: t.accountId, amountCents: t.amountCents,
      dateISO: t.date, refMonth: t.refMonth, refYear: t.refYear, refAuto: false,
      categoryId: t.categoryId ?? '', who: whoOf(t), description: t.description,
      installments: '1', installmentStart: '1',
      budgetGroup: t.budgetGroup ?? '',
    });
    setShowForm(true);
  };
  const onDateChange = (dateISO: string) => setForm((f) => {
    if (!f.refAuto) return { ...f, dateISO };
    const { y, m } = isoParts(dateISO);
    return { ...f, dateISO, refMonth: m + 1, refYear: y };
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.accountId || form.amountCents <= 0) { toast({ title: 'Preencha conta e valor', variant: 'destructive' }); return; }
    setBusy(true);
    try {
      if (editing?.source === 'import') {
        // valor, data, conta e descrição são do banco: manda só a classificação
        await updateTransaction(editing.id, {
          categoryId: form.categoryId || null, ...whoPatch(form.who), budgetGroup: form.budgetGroup || null,
        });
        toast({ title: 'Lançamento atualizado' });
      } else if (editing) {
        await updateTransaction(editing.id, {
          accountId: form.accountId, amountCents: form.amountCents, dateISO: form.dateISO,
          refMonth: form.refMonth, refYear: form.refYear,
          categoryId: form.categoryId || null, ...whoPatch(form.who),
          description: form.description, budgetGroup: form.budgetGroup || null,
        });
        toast({ title: 'Lançamento atualizado' });
      } else {
        await addTransaction({
          kind: form.kind, accountId: form.accountId, amountCents: form.amountCents, dateISO: form.dateISO,
          refMonth: form.refAuto ? undefined : form.refMonth, refYear: form.refAuto ? undefined : form.refYear,
          categoryId: form.categoryId || null, ...whoPatch(form.who), description: form.description,
          installments: nInst, installmentStart: parseInt(form.installmentStart, 10) || 1,
          budgetGroup: form.budgetGroup || null,
        });
        toast({ title: 'Lançamento registrado' });
      }
      resetForm();
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const openTransfer = () => {
    setTransferForm({
      fromAccountId: spendingAccounts[0]?.id ?? '', toAccountId: spendingAccounts[1]?.id ?? '',
      amountCents: 0, dateISO: today, description: '', memberId: userId ?? '',
    });
    setShowTransfer(true);
  };
  const resetTransfer = () => setShowTransfer(false);
  const transferOverdrawWarn = transferForm.fromAccountId && transferForm.amountCents > 0
    && wouldOverdraw(transferForm.fromAccountId, transferForm.amountCents);

  const submitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferForm.fromAccountId || !transferForm.toAccountId || transferForm.amountCents <= 0) {
      toast({ title: 'Preencha as contas e o valor', variant: 'destructive' }); return;
    }
    if (transferForm.fromAccountId === transferForm.toAccountId) {
      toast({ title: 'Escolha duas contas diferentes', variant: 'destructive' }); return;
    }
    setTransferBusy(true);
    try {
      await createTransfer(
        transferForm.fromAccountId, transferForm.toAccountId, transferForm.amountCents, transferForm.dateISO,
        transferForm.memberId || null, transferForm.description,
      );
      toast({ title: 'Transferência registrada' });
      resetTransfer();
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setTransferBusy(false); }
  };

  const newLabel = isIncome ? 'Nova receita' : 'Novo lançamento';
  const filterCategories = activeCategories.filter((c) => c.kind === kind);
  const filterAccounts = [...spendingAccounts, ...cards];
  const hasActiveFilter = !!search || !!filterAccountId || !!filterCategoryId || !!filterMemberId;
  const clearFilters = () => { setSearch(''); setFilterAccountId(''); setFilterCategoryId(''); setFilterMemberId(''); };

  return (
    <div className="space-y-4">
      {!embedded && <PageHeader title={isIncome ? 'Receitas' : 'Lançamentos'} subtitle={`Competência de ${mes} de ${year}`} extra={locked ? <LockPill /> : undefined} />}

      {!embedded && (
        <OnboardingTip pageKey={isIncome ? 'receitas' : 'lancamentos'} title={isIncome ? 'Todo recebimento entra aqui' : 'Todo gasto entra aqui'}>
          {isIncome
            ? 'Lance salário, extras ou qualquer entrada avulsa. Recebimento fixo todo mês? Cadastre em Fixos em vez de lançar na mão.'
            : 'Os gastos chegam do banco sozinhos, já com categoria. Se quiser, toque em “Quem?” pra dizer quem gastou ou em Editar pra trocar a categoria — nada disso é obrigatório.'}
        </OnboardingTip>
      )}

      {locked && !embedded && (
        <div className="flex items-center gap-2 rounded-[12px] border border-[#F2C98A] bg-[#F3EBE5] p-3 text-[12.5px] text-[#5C4C45]">
          <Lock className="h-4 w-4 shrink-0 text-[#8A6A57]" /> Mês fechado — lançamentos com competência aqui não podem ser criados ou editados. Reabra em Ajustes › Períodos.
        </div>
      )}

      {/* tiles */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3">
        <Tile label={`Saídas de ${mes}`} value={formatBRL(totals.expense)} valueClass="text-[#C8452F]" />
        <Tile label={`Entradas de ${mes}`} value={formatBRL(totals.income)} valueClass="text-[#1F7A52]" />
        <Tile
          label="Resultado do mês"
          value={formatBRL(totals.net)}
          dark
          valueClass={totals.net >= 0 ? 'text-pos' : 'text-neg'}
        />
      </div>

      {/* barra de ferramentas */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-[19px] w-[19px] -translate-y-1/2 text-[#A9968C]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por descrição, conta, categoria ou valor"
            className="h-10 w-full rounded-[11px] border border-border bg-card pl-10 pr-3 text-[13.5px] text-foreground outline-none placeholder:text-[#A9968C] focus:border-primary"
          />
        </div>
        <Button variant="outline" onClick={openTransfer} disabled={locked || spendingAccounts.length < 2} className="shrink-0">
          <ArrowRightLeft className="mr-2 h-4 w-4" /> Transferir
        </Button>
        <Button onClick={openNew} disabled={locked} className="shrink-0"><Plus className="mr-2 h-4 w-4" /> {newLabel}</Button>
      </div>

      {/* filtros */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Select value={filterAccountId || 'all'} onValueChange={(v) => setFilterAccountId(v === 'all' ? '' : v)}>
          <SelectTrigger className="h-9 text-[12.5px]"><SelectValue placeholder="Conta" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as contas</SelectItem>
            {filterAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterCategoryId || 'all'} onValueChange={(v) => setFilterCategoryId(v === 'all' ? '' : v)}>
          <SelectTrigger className="h-9 text-[12.5px]"><SelectValue placeholder="Categoria" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as categorias</SelectItem>
            {filterCategories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filterMemberId || 'all'} onValueChange={(v) => setFilterMemberId(v === 'all' ? '' : v)}>
          <SelectTrigger className="h-9 text-[12.5px]"><SelectValue placeholder="Quem gastou" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos (quem gastou)</SelectItem>
            {whoOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {hasActiveFilter && (
          <Button variant="ghost" onClick={clearFilters} className="h-9 justify-self-start px-2 text-[12.5px] text-muted-foreground">
            Limpar filtros
          </Button>
        )}
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<ArrowLeftRight className="h-10 w-10" />}
          title={hasActiveFilter ? 'Nada encontrado' : isIncome ? 'Nenhuma entrada neste mês' : 'Nenhuma saída neste mês'}
          hint={hasActiveFilter ? 'Tente outro termo ou limpe os filtros.' : isIncome ? 'Registre salário, freelas, reembolsos…' : 'Registre compras, contas, pagamentos…'} />
      ) : (
        <>
          {/* tabela desktop */}
          <div className="hidden overflow-hidden rounded-[16px] border border-border bg-card md:block">
            <div className={cn('grid gap-3 border-b border-border bg-[#FDFAF8] px-[22px] py-3 text-[11px] font-bold uppercase tracking-[0.1em] text-[#7E6E66]', COLS)}>
              <span>Descrição</span><span>Data</span><span>Conta</span><span>Categoria</span><span>Quem</span>
              <span className="text-right">Valor</span><span />
            </div>
            {rows.map((t) => {
              const desc = t.description || (t.kind === 'transfer' ? 'Transferência' : categoryName(t.categoryId));
              const dot = t.kind === 'income' ? 'bg-[#2A8F63]' : t.kind === 'expense' ? 'bg-primary' : 'bg-[#C6B4AA]';
              const valClass = t.kind === 'income' ? 'text-[#1F7A52]' : t.kind === 'expense' ? 'text-foreground' : 'text-[#7E6E66]';
              const sign = t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '';
              return (
                <div key={t.id} className={cn('group grid items-center gap-3 border-b border-[#F4EDE7] px-[22px] py-[13px] transition-colors last:border-0 hover:bg-[#FDFAF8]', COLS, t.status === 'pending' && 'opacity-[.62]')}>
                  <span className="flex min-w-0 items-center gap-2">
                    <i className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />
                    <span className="truncate text-[14px] font-semibold text-foreground">{desc}</span>
                    {t.installmentOf && t.installmentOf > 1 && (
                      <span className="shrink-0 rounded-full border border-[#E2D7CF] px-1.5 py-px text-[10.5px] font-bold text-[#7E6E66]">{t.installmentNo}/{t.installmentOf}</span>
                    )}
                    {t.budgetGroup && (
                      <span className="shrink-0 rounded-full border border-[#E2D7CF] px-1.5 py-px text-[10px] font-bold uppercase text-[#7E6E66]" title="Orçamento 50/30/20: grupo sobrescrito só pra este lançamento">
                        {t.budgetGroup}
                      </span>
                    )}
                    {t.status === 'pending' && (
                      <span className="shrink-0 rounded-full bg-[#F4EDE7] px-1.5 py-px text-[10.5px] font-bold text-[#8A6A57]">
                        {t.source === 'import' ? 'previsto no banco' : 'conta chegou'}
                      </span>
                    )}
                    <ImportBadges t={t} />
                  </span>
                  <span className="text-[13px] tabular-nums text-[#5C4C45]">{formatDayMonth(t.date)}</span>
                  <span className="truncate text-[12.5px] text-[#5C4C45]">
                    {accountName(t.accountId)}{t.kind === 'transfer' && transferPeer(t) && ` → ${accountName(transferPeer(t)?.accountId)}`}
                  </span>
                  <span className="truncate text-[12.5px] text-[#5C4C45]">{t.categoryId ? categoryName(t.categoryId) : '—'}</span>
                  <span className="min-w-0 text-[12.5px] text-[#5C4C45]">
                    {t.kind === 'expense' ? <WhoPicker t={t} disabled={locked} /> : t.memberId ? memberName(t.memberId).split(' ')[0] : '—'}
                  </span>
                  <span className={cn('text-right text-[14px] font-bold tabular-nums', valClass)}>{sign}{formatBRL(t.amountCents)}</span>
                  <span className="flex justify-end gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    {!locked && t.kind !== 'transfer' && (
                      <button type="button" onClick={() => openEdit(t)} className="rounded p-1 text-muted-foreground hover:text-foreground">
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {!locked && t.source !== 'import' && (
                      <ConfirmDialog
                        title={t.kind !== 'transfer' ? 'Excluir lançamento?' : isInvoicePayment(t) ? 'Estornar pagamento de fatura?' : 'Desfazer transferência?'}
                        description={t.kind !== 'transfer' ? 'Essa ação não pode ser desfeita.' : isInvoicePayment(t) ? 'A fatura volta a ficar em aberto.' : 'O valor volta pra conta de origem.'}
                        confirmLabel={t.kind === 'transfer' ? 'Estornar' : 'Excluir'}
                        onConfirm={() => deleteTransaction(t.id)}
                        trigger={<button type="button" className="rounded p-1 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></button>}
                      />
                    )}
                  </span>
                </div>
              );
            })}
            <div className="px-[22px] py-3.5 text-[12.5px] text-[#7E6E66]">
              Competência de {mes} · {rows.length} de {kindTx.length} lançamentos
            </div>
          </div>

          {/* card-list mobile */}
          <div className="space-y-2 md:hidden">
            {rows.map((t) => {
              const desc = t.description || (t.kind === 'transfer' ? 'Transferência' : categoryName(t.categoryId));
              const dot = t.kind === 'income' ? 'bg-[#2A8F63]' : t.kind === 'expense' ? 'bg-primary' : 'bg-[#C6B4AA]';
              const valClass = t.kind === 'income' ? 'text-[#1F7A52]' : t.kind === 'expense' ? 'text-foreground' : 'text-[#7E6E66]';
              const sign = t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '';
              return (
                <div key={t.id} className={cn('rounded-[14px] border border-border bg-card p-3.5', t.status === 'pending' && 'opacity-[.62]')}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <i className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />
                      <span className="truncate text-[14px] font-semibold text-foreground">{desc}</span>
                      <ImportBadges t={t} />
                    </span>
                    <span className={cn('shrink-0 text-[14px] font-bold tabular-nums', valClass)}>{sign}{formatBRL(t.amountCents)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#7E6E66]">
                    <span>{formatDayMonth(t.date)}</span><span>·</span>
                    <span>{accountName(t.accountId)}{t.kind === 'transfer' && transferPeer(t) && ` → ${accountName(transferPeer(t)?.accountId)}`}</span>
                    {t.categoryId && <><span>·</span><span>{categoryName(t.categoryId)}</span></>}
                    {t.kind !== 'expense' && t.memberId && <><span>·</span><span>{memberName(t.memberId).split(' ')[0]}</span></>}
                    {t.installmentOf && t.installmentOf > 1 && <span>· {t.installmentNo}/{t.installmentOf}</span>}
                    {t.budgetGroup && <span>· {t.budgetGroup}</span>}
                  </div>
                  {!locked && (t.kind !== 'transfer' || t.source !== 'import') && (
                    <div className="mt-2 flex items-center gap-2">
                      {t.kind === 'expense' && <WhoPicker t={t} />}
                      {t.kind !== 'transfer' && (
                        <Button variant="ghost" size="sm" className="ml-auto h-8 text-[#5C4C45]" onClick={() => openEdit(t)}>
                          <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
                        </Button>
                      )}
                      {t.source !== 'import' && <ConfirmDialog
                        title={t.kind !== 'transfer' ? 'Excluir lançamento?' : isInvoicePayment(t) ? 'Estornar pagamento de fatura?' : 'Desfazer transferência?'}
                        description={t.kind !== 'transfer' ? 'Essa ação não pode ser desfeita.' : isInvoicePayment(t) ? 'A fatura volta a ficar em aberto.' : 'O valor volta pra conta de origem.'}
                        confirmLabel={t.kind === 'transfer' ? 'Estornar' : 'Excluir'}
                        onConfirm={() => deleteTransaction(t.id)}
                        trigger={<Button variant="ghost" size="sm" className="h-8 text-muted-foreground hover:text-destructive"><Trash2 className="h-3.5 w-3.5" /></Button>}
                      />}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* dialog nova/editar */}
      <Dialog open={showForm} onOpenChange={(o) => (o ? setShowForm(true) : resetForm())}>
        <DialogContent className={cn('sm:max-w-lg', SHEET_DIALOG_CLASS)}>
          <div className="mx-auto mb-1 h-[5px] w-11 shrink-0 rounded-full bg-[#DDD1C9] sm:hidden" />
          <DialogHeader>
            <DialogTitle>{editing ? 'Editar' : 'Nova'} {isIncome ? 'entrada' : 'saída'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            {editing?.source === 'import' && (
              <div className="rounded-[12px] bg-[#F3EBE5] p-3 text-[13px] text-[#5C4C45]">
                <div className="flex justify-between gap-3 font-semibold text-foreground">
                  <span className="min-w-0 break-words">{editing.description}</span>
                  <span className="shrink-0 tabular-nums">{formatBRL(editing.amountCents)}</span>
                </div>
                <div className="mt-0.5">{formatDayMonth(editing.date)} · {accountName(editing.accountId)}</div>
                <div className="mt-1 text-[12px]">Valor, data e conta vêm do banco. O que está abaixo é opcional.</div>
              </div>
            )}
            {editing?.source !== 'import' && (<>
            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Input autoFocus value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder={isIncome ? 'Ex: Salário, freela' : 'Ex: Mercado, Uber'} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Valor</Label>
                <MoneyInput valueCents={form.amountCents} onChangeCents={(c) => setForm((f) => ({ ...f, amountCents: c }))} required />
              </div>
              <div className="space-y-1.5">
                <Label>Data</Label>
                <Input type="date" value={form.dateISO} onChange={(e) => onDateChange(e.target.value)} required />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Conta</Label>
              <Select value={form.accountId} onValueChange={(v) => setForm((f) => ({ ...f, accountId: v }))}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {spendingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  {!isIncome && cards.map((a) => <SelectItem key={a.id} value={a.id}>Cartão · {a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            {cardRef && (
              <p className="rounded-[12px] bg-[#F3EBE5] p-3 text-[12px] text-[#5C4C45]">
                Compra no cartão → competência da fatura de <strong>{MONTHS_PT[cardRef.refMonth - 1]} {cardRef.refYear}</strong>.
              </p>
            )}
            {!isCard && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Competência</Label>
                  <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <input type="checkbox" checked={form.refAuto}
                      onChange={(e) => setForm((f) => {
                        if (!e.target.checked) return { ...f, refAuto: false };
                        const { y, m } = isoParts(f.dateISO);
                        return { ...f, refAuto: true, refMonth: m + 1, refYear: y };
                      })} />
                    seguir a data
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Select value={String(form.refMonth)} disabled={form.refAuto}
                    onValueChange={(v) => setForm((f) => ({ ...f, refMonth: parseInt(v, 10) }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{MONTHS_PT.map((mn, i) => <SelectItem key={i} value={String(i + 1)}>{mn}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input type="number" value={form.refYear} disabled={form.refAuto}
                    onChange={(e) => setForm((f) => ({ ...f, refYear: parseInt(e.target.value, 10) || f.refYear }))} />
                </div>
              </div>
            )}
            </>)}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Categoria</Label>
                <Select value={form.categoryId} onValueChange={(v) => setForm((f) => ({ ...f, categoryId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                  <SelectContent>{categoriesForKind.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{isIncome ? 'De quem' : 'Quem gastou'}</Label>
                <Select value={form.who} onValueChange={(v) => setForm((f) => ({ ...f, who: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{whoOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>

            {form.kind === 'expense' && form.categoryId && (
              <div className="space-y-1.5">
                <Label>Orçamento (50/30/20)</Label>
                <Select value={form.budgetGroup || 'default'}
                  onValueChange={(v) => setForm((f) => ({ ...f, budgetGroup: v === 'default' ? '' : v as 'necessidade' | 'desejo' }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Padrão da categoria</SelectItem>
                    <SelectItem value="necessidade">Necessidade (só este lançamento)</SelectItem>
                    <SelectItem value="desejo">Desejo (só este lançamento)</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">
                  Pra quando a categoria varia — ex.: Uber pro trabalho é Necessidade, mas essa corrida foi Desejo.
                </p>
              </div>
            )}

            {!editing && isCard && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Total de parcelas</Label>
                    <Input type="number" min="1" max="60" value={form.installments}
                      onChange={(e) => setForm((f) => ({ ...f, installments: e.target.value }))} className="text-center" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Está na parcela nº</Label>
                    <Input type="number" min="1" max={form.installments || '1'} value={form.installmentStart}
                      onChange={(e) => setForm((f) => ({ ...f, installmentStart: e.target.value }))}
                      className="text-center" disabled={nInst <= 1} />
                  </div>
                </div>
                {nInst > 1 && form.amountCents > 0 && (() => {
                  const p = splitInstallments(form.amountCents, nInst);
                  const s = Math.min(Math.max(1, parseInt(form.installmentStart, 10) || 1), nInst);
                  return (
                    <p className="text-[11px] text-muted-foreground">
                      {nInst}× de {formatBRL(p[0])}{p[nInst - 1] !== p[0] && ` (última ${formatBRL(p[nInst - 1])})`}
                      {s > 1 && ` · lança só as parcelas ${s} a ${nInst} (${nInst - s + 1} restantes, a partir deste mês)`}
                    </p>
                  );
                })()}
              </div>
            )}

            {(overdrawWarn || limitWarn) && (
              <p className="flex items-start gap-2 rounded-[12px] border border-[#E7B7A6] bg-[#FBE9E4] p-3 text-[12px] text-[#8A3B25]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {overdrawWarn
                  ? 'Saldo insuficiente nesta conta — ajuste o valor ou escolha outra conta.'
                  : 'Ultrapassa o limite do cartão — ajuste o valor ou escolha outra forma de pagamento.'}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={resetForm}>Cancelar</Button>
              <Button type="submit" disabled={busy || !!overdrawWarn || !!limitWarn}>
                {busy ? 'Salvando…' : editing ? 'Salvar' : 'Registrar'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* dialog transferência entre contas */}
      <Dialog open={showTransfer} onOpenChange={(o) => (o ? setShowTransfer(true) : resetTransfer())}>
        <DialogContent className={cn('sm:max-w-md', SHEET_DIALOG_CLASS)}>
          <DialogHeader><DialogTitle>Transferir entre contas</DialogTitle></DialogHeader>
          <form onSubmit={submitTransfer} className="space-y-4">
            <p className="text-[12px] text-muted-foreground">
              Move dinheiro de uma conta pra outra — não entra como receita nem despesa. Pra cartão, use "Pagar fatura" em Cartões.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>De</Label>
                <Select value={transferForm.fromAccountId} onValueChange={(v) => setTransferForm((f) => ({ ...f, fromAccountId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Origem" /></SelectTrigger>
                  <SelectContent>{spendingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Para</Label>
                <Select value={transferForm.toAccountId} onValueChange={(v) => setTransferForm((f) => ({ ...f, toAccountId: v }))}>
                  <SelectTrigger><SelectValue placeholder="Destino" /></SelectTrigger>
                  <SelectContent>
                    {spendingAccounts.filter((a) => a.id !== transferForm.fromAccountId)
                      .map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Valor</Label>
                <MoneyInput valueCents={transferForm.amountCents}
                  onChangeCents={(c) => setTransferForm((f) => ({ ...f, amountCents: c }))} autoFocus required />
              </div>
              <div className="space-y-1.5">
                <Label>Data</Label>
                <Input type="date" value={transferForm.dateISO}
                  onChange={(e) => setTransferForm((f) => ({ ...f, dateISO: e.target.value }))} required />
              </div>
            </div>
            {transferOverdrawWarn && (
              <p className="flex items-start gap-2 rounded-[12px] border border-[#E7B7A6] bg-[#FBE9E4] p-3 text-[12px] text-[#8A3B25]">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Saldo insuficiente na conta de origem — ajuste o valor ou escolha outra conta.
              </p>
            )}
            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Input value={transferForm.description}
                onChange={(e) => setTransferForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Opcional — ex: Reserva de emergência" />
            </div>
            <div className="space-y-1.5">
              <Label>Quem fez</Label>
              <Select value={transferForm.memberId} onValueChange={(v) => setTransferForm((f) => ({ ...f, memberId: v }))}>
                <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                <SelectContent>{members.map((m) => <SelectItem key={m.userId} value={m.userId}>{m.profile?.name ?? '—'}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={resetTransfer}>Cancelar</Button>
              <Button type="submit" disabled={transferBusy || !!transferOverdrawWarn}>
                {transferBusy ? 'Transferindo…' : 'Transferir'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LockPill() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[#F2C98A] bg-[#4A3A2A]/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#B35A3A]">
      <Lock className="h-3 w-3" /> mês fechado
    </span>
  );
}

function Tile({ label, value, valueClass, dark }: { label: string; value: string; valueClass?: string; dark?: boolean }) {
  return (
    <div className={cn('rounded-2xl border px-[18px] py-4', dark ? 'border-ink bg-ink' : 'border-border bg-card')}>
      <p className={cn('text-[11.5px] font-semibold', dark ? 'text-[#9C8A80]' : 'text-[#7E6E66]')}>{label}</p>
      <p className={cn('text-[22px] font-bold tabular-nums', dark ? 'text-on-ink' : 'text-foreground', valueClass)}>{value}</p>
    </div>
  );
}

/** Marcador de lançamento que veio do banco (Open Finance). */
function ImportBadges({ t }: { t: Transaction }) {
  if (t.source !== 'import') return null;
  return <Landmark className="h-[14px] w-[14px] shrink-0 text-[#7E6E66]" aria-label="Veio do banco" />;
}
