// O que se repete todo mês. Quando o banco registra, a conta fixa se marca sozinha.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { isOnce } from '@/core';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EndFixo } from '@/components/EndFixo';
import { Field } from '@/components/Field';
import { FixoIcon } from '@/components/FixoIcon';
import { FixoQuestions } from '@/components/FixoQuestions';
import { FixoSheet, FixoSuggestion, type FixoRef } from '@/components/FixoSheet';
import { fixoHow, fixoWhen } from '@/components/fixoText';
import { MoneyInput } from '@/components/MoneyInput';
import { EmptyState, PageHeader, PageLoading } from '@/components/PageHeader';
import { RowSelect } from '@/components/Picker';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useAccountOption, useAccountTitle, useCategoryOptions } from '@/hooks/use-options';
import { FALLBACK_ICON, iconFor, ICONS } from '@/lib/icons';
import { useRun } from '@/hooks/use-run';
import { addDaysISO, dayOfMonthISO, formatDayMonthShort, isoParts, MONTHS_PT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { CategoryKind, Recurrence } from '@/types';

/** janela do "está chegando" */
const SOON_DAYS = 10;

interface FormState {
  description: string; kind: CategoryKind; amountCents: number;
  categoryId: string; accountId: string; day: string;
  autopay: boolean; variableAmount: boolean; shared: boolean;
  installmentsTotal: string; installmentsDone: string; icon: string;
}
const EMPTY: FormState = {
  description: '', kind: 'expense', amountCents: 0, categoryId: '', accountId: '',
  day: '5', autopay: false, variableAmount: false, shared: false, installmentsTotal: '', installmentsDone: '0', icon: '',
};
const formOf = (r: Recurrence): FormState => ({
  description: r.description, kind: r.kind, amountCents: r.amountCents,
  categoryId: r.categoryId ?? '', accountId: r.accountId ?? '',
  day: String(r.day), autopay: r.autopay, variableAmount: r.variableAmount, shared: r.shared,
  installmentsTotal: r.installmentsTotal ? String(r.installmentsTotal) : '', installmentsDone: String(r.installmentsDone ?? 0), icon: r.icon ?? '',
});

export default function Recurrences() {
  const { loading, today, selectedMonth, recurrences, recurrenceOccurrences, isPeriodLocked, amountSuggestion } = useFinance();
  const { month, year } = selectedMonth;
  const [params, setParams] = useSearchParams();
  const [fixo, setFixo] = useState<FixoRef | null>(null);
  const [form, setForm] = useState<{ rec: Recurrence | null } | null>(null);

  // "Editar" de qualquer tela chega aqui pelo endereço
  const editId = params.get('editar');
  useEffect(() => {
    if (!editId || loading) return;
    const rec = recurrences.find((r) => r.id === editId);
    setFixo(null);
    if (rec) setForm({ rec });
    setParams({}, { replace: true });
  }, [editId, loading, recurrences, setParams]);

  const current = today.slice(0, 7) === `${year}-${String(month + 1).padStart(2, '0')}`;
  const { bills, incomes, groups } = useMemo(() => {
    const of = (m: number, y: number): FixoRef[] => recurrenceOccurrences(m, y).filter((o) => !isOnce(o.recurrence)).map((occ) => ({ occ, month: m, year: y }));
    const all = of(month, year).sort((x, y) => x.occ.dueDateISO.localeCompare(y.occ.dueDateISO));
    const kind = (k: CategoryKind) => all.filter((f) => f.occ.recurrence.kind === k);
    const soon = addDaysISO(today, SOON_DAYS);
    const next = new Date(year, month + 1, 1);
    // o que vence na virada do mês já aparece, senão a pessoa só lembra depois
    const ahead = current ? of(next.getMonth(), next.getFullYear()).filter((f) => f.occ.recurrence.kind === 'expense' && f.occ.dueDateISO <= soon) : [];
    const open = [...kind('expense'), ...ahead].filter((f) => f.occ.status !== 'paid');
    const mine = open.filter((f) => !f.occ.onCard);
    return {
      bills: kind('expense'), incomes: kind('income'),
      groups: [
        { title: 'Atrasadas', items: mine.filter((f) => f.occ.dueDateISO < today) },
        { title: `Vencem em até ${SOON_DAYS} dias`, items: mine.filter((f) => f.occ.dueDateISO >= today && f.occ.dueDateISO <= soon) },
        { title: current ? 'Mais pra frente' : 'A pagar', items: mine.filter((f) => f.occ.dueDateISO > soon) },
        { title: 'Entram sozinhas na fatura', items: open.filter((f) => f.occ.onCard) },
        { title: 'Entradas', items: kind('income').sort((x, y) => Number(x.occ.status === 'paid') - Number(y.occ.status === 'paid')) },
        { title: 'Pagas', items: kind('expense').filter((f) => f.occ.status === 'paid') },
      ].filter((g) => g.items.length > 0),
    };
  }, [recurrenceOccurrences, month, year, today, current]);

  if (loading) return <PageLoading />;
  const locked = isPeriodLocked(month, year);
  const sum = (list: FixoRef[]) => list.reduce((s, f) => s + f.occ.amountCents, 0);
  const paid = bills.filter((f) => f.occ.status === 'paid');
  const left = sum(bills) - sum(paid);
  const changed = recurrences.filter((r) => r.active && (!r.endDate || r.endDate >= today) && amountSuggestion(r));

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Contas fixas" month action={!locked && <Button size="sm" onClick={() => setForm({ rec: null })}>Nova</Button>} />
      {bills.length + incomes.length === 0 && <EmptyState title="Nenhuma conta fixa neste mês" hint="Salário, aluguel, assinaturas: o que se repete todo mês." />}
      {bills.length > 0 && (
        <section className="mt-2">
          <p className="font-semibold">{left > 0 ? 'Falta pagar' : 'Tudo pago'}</p>
          <div className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(left > 0 ? left : sum(paid))}</div>
          <div className="mt-3 flex gap-1" role="img" aria-label={`${paid.length} de ${bills.length} pagas`}>
            {bills.map((f, i) => <span key={f.occ.recurrence.id} className={cn('h-2 flex-1 rounded', i < paid.length ? 'bg-good' : 'bg-border')} />)}
          </div>
          <p className="mt-2 text-[15px] text-muted-foreground">{paid.length} de {bills.length} pagas, {formatBRL(sum(bills))} no mês</p>
        </section>
      )}
      {current && <FixoQuestions className="mt-6" />}
      {groups.map(({ title, items }) => (
        <section key={title}>
          <H2 aside={formatBRL(sum(items))}>{title}</H2>
          {items.map((f) => <FixoRow key={`${f.occ.recurrence.id}${f.month}`} fixo={f} onClick={() => setFixo(f)} />)}
        </section>
      ))}
      {changed.length > 0 && !locked && (
        <section>
          <H2>O valor mudou?</H2>
          {changed.map((r) => <FixoSuggestion key={r.id} rec={r} named />)}
        </section>
      )}

      <Ended />

      <FixoSheet fixo={fixo} onClose={() => setFixo(null)} />
      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.rec ? 'Editar conta fixa' : 'Nova conta fixa'}>
        {form && <RecurrenceForm key={form.rec?.id ?? 'nova'} rec={form.rec} close={() => setForm(null)} />}
      </Sheet>
    </div>
  );
}

/** Contas que acabaram: ficam guardadas aqui, com volta. */
function Ended() {
  const { recurrences, today, updateRecurrence } = useFinance();
  const [open, setOpen] = useState(false);
  const { busy, run } = useRun();
  const { y, m } = isoParts(today);
  const monthEnd = dayOfMonthISO(y, m, 31);
  const list = recurrences.filter((r) => r.active && !isOnce(r) && r.endDate && r.endDate <= monthEnd).sort((a, b) => b.endDate!.localeCompare(a.endDate!));
  if (list.length === 0) return null;
  return (
    <section>
      <H2 aside={<button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="-my-3 h-11 font-semibold text-foreground">{open ? 'Esconder' : `Ver ${list.length}`}</button>}>Encerradas</H2>
      {open && list.map((r) => {
        const end = isoParts(r.endDate!);
        return (
          <div key={r.id} className="flex items-center gap-[13px] border-b border-border py-[13px]">
            <FixoIcon rec={r} className="opacity-60" />
            <p className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{r.description}</span>
              <span className="block text-[14px] text-muted-foreground">até {MONTHS_PT[end.m].toLowerCase()} de {end.y}</span>
            </p>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void run(() => updateRecurrence(r.id, { endDate: null }), `${r.description} voltou`)}>Voltar a ter</Button>
          </div>
        );
      })}
    </section>
  );
}

/** O que é, como se paga, quanto e em quantos dias. */
function FixoRow({ fixo: { occ: o }, onClick }: { fixo: FixoRef; onClick: () => void }) {
  const { today } = useFinance();
  const accountTitle = useAccountTitle();
  const income = o.recurrence.kind === 'income'; const paid = o.status === 'paid';
  const late = !paid && !o.onCard && o.dueDateISO < today;
  const near = !paid && !income && !o.onCard && !late && o.dueDateISO <= addDaysISO(today, 1);
  const parcel = o.installmentsTotal && o.installmentNo != null ? `, ${o.installmentNo} de ${o.installmentsTotal}` : '';
  const state = o.amountCents === 0 ? 'não teve' : income ? 'recebido' : o.onCard ? 'na fatura' : 'pago';
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-[13px] border-b border-border py-[13px] text-left transition-colors active:bg-muted/70 lg:hover:bg-muted/50">
      <FixoIcon rec={o.recurrence} className={cn('h-[44px] w-[44px] rounded-[14px]', paid && 'opacity-60')} />
      <span className="min-w-0 flex-1">
        <span className={cn('block truncate font-semibold', paid && 'text-muted-foreground')}>{o.recurrence.description}</span>
        <span className="block text-[14px] leading-snug text-muted-foreground">{formatDayMonthShort(o.dueDateISO)}, {fixoHow(o, accountTitle)}{parcel}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn('block font-semibold', paid ? 'text-muted-foreground' : income && 'text-good')}>{formatBRL(o.amountCents)}</span>
        <span className={cn('flex items-center justify-end gap-1 text-[14px]', late || near ? 'font-semibold text-bad' : 'text-muted-foreground')}>
          {paid && <Check aria-hidden="true" className="h-4 w-4 text-good" />}{paid ? state : fixoWhen(o.dueDateISO, today)}
        </span>
      </span>
    </button>
  );
}

function RecurrenceForm({ rec: editing, close }: { rec: Recurrence | null; close: () => void }) {
  const {
    selectedMonth: { month, year }, spendingAccounts, cards, members, categoryName,
    addRecurrence, updateRecurrence, deleteRecurrence,
  } = useFinance();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(() => (editing ? formOf(editing) : EMPTY));
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const expense = form.kind === 'expense';
  const accountOption = useAccountOption();
  const categories = useCategoryOptions(form.kind);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.description || form.amountCents <= 0 || !form.day) {
      toast({ title: 'Preencha descrição, valor e dia', variant: 'destructive' });
      return;
    }
    if (form.kind === 'expense' && !form.accountId) {
      toast({ title: 'Escolha a forma de pagamento', variant: 'destructive' });
      return;
    }
    const totalParc = form.installmentsTotal ? parseInt(form.installmentsTotal, 10) : null;
    const doneParc = parseInt(form.installmentsDone, 10) || 0;
    if (totalParc != null && (totalParc < 1 || doneParc < 0 || doneParc >= totalParc)) {
      toast({ title: 'Parcelas inválidas', description: 'As já pagas precisam ser menos que o total.', variant: 'destructive' });
      return;
    }
    setBusy(true);
    const base = {
      description: form.description, kind: form.kind, amountCents: form.amountCents,
      categoryId: form.categoryId || null, accountId: form.accountId || null,
      day: parseInt(form.day, 10),
      autopay: form.kind === 'expense' && form.autopay,
      variableAmount: form.variableAmount,
      shared: form.kind === 'expense' && members.length > 1 && form.shared,
      installmentsTotal: totalParc,
      installmentsDone: totalParc != null ? doneParc : 0,
      // só vai quando mudou: o ícone é detalhe, não pode impedir de salvar o resto
      ...(form.icon !== (editing?.icon ?? '') ? { icon: form.icon || null } : {}),
    };
    try {
      if (editing) {
        await updateRecurrence(editing.id, base);
        toast({ title: 'Conta fixa atualizada' });
      } else {
        // começa a valer a partir do mês que está sendo visto
        await addRecurrence({ ...base, startDate: dayOfMonthISO(year, month, 1), endDate: null });
        toast({ title: 'Conta fixa criada' });
      }
      close();
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const total = parseInt(form.installmentsTotal, 10) || 0;
  const left = Math.max(0, total - (parseInt(form.installmentsDone, 10) || 0));
  const accountOptions = [
    ...(expense ? [] : [{ value: '', label: 'Qualquer conta' }]),
    ...spendingAccounts.map(accountOption),
    ...(expense ? cards : []).map(accountOption),
  ];
  const auto = iconFor(form.description, null, form.categoryId ? categoryName(form.categoryId) : '');
  const AutoIcon = auto?.Icon ?? FALLBACK_ICON[form.kind];

  return (
    <form onSubmit={submit} className="space-y-5 pt-2">
      <div className="flex gap-2">
        {(['expense', 'income'] as CategoryKind[]).map((k) => (
          <button key={k} type="button" aria-pressed={form.kind === k} onClick={() => set({ kind: k, categoryId: '' })}
            className={cn('h-11 rounded-full px-[17px] font-semibold transition-colors', form.kind === k ? 'bg-ink text-white' : 'bg-muted')}>
            {k === 'income' ? 'Entrada' : 'Saída'}
          </button>
        ))}
      </div>
      <Field label="Nome"><Input value={form.description} onChange={(e) => set({ description: e.target.value })} placeholder="Aluguel, salário, Netflix" required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor previsto"><MoneyInput valueCents={form.amountCents} onChangeCents={(c) => set({ amountCents: c })} required /></Field>
        <Field label="Dia do mês">
          <Input type="number" min="1" max="31" value={form.day === '0' ? '' : form.day} disabled={form.day === '0'}
            placeholder={form.day === '0' ? 'último' : ''} onChange={(e) => set({ day: e.target.value })} required={form.day !== '0'} />
        </Field>
      </div>
      <div>
        <Toggle label="No último dia do mês" checked={form.day === '0'} onChange={(v) => set({ day: v ? '0' : '5' })} />
        <RowSelect label={expense ? 'Paga com' : 'Entra em'} value={form.accountId} options={accountOptions} onChange={(v) => set({ accountId: v })} />
        <RowSelect grid label="Categoria" value={form.categoryId} onChange={(v) => set({ categoryId: v })} options={categories} />
        <RowSelect grid label="Ícone" value={form.icon} onChange={(v) => set({ icon: v })}
          options={[{ value: '', label: 'Pelo nome', icon: <AutoIcon className="h-6 w-6" /> }, ...ICONS.map(({ key, label, Icon }) => ({ value: key, label, icon: <Icon className="h-6 w-6" /> }))]} />
        <Toggle label="O valor muda todo mês" checked={form.variableAmount} onChange={(v) => set({ variableAmount: v })} />
        {expense && <Toggle label="Débito automático" checked={form.autopay} onChange={(v) => set({ autopay: v })} />}
        {expense && members.length > 1 && <Toggle label="Gasto dos dois" checked={form.shared} onChange={(v) => set({ shared: v })} />}
      </div>
      {expense && (
        <div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Total de parcelas"><Input type="number" min="1" max="480" placeholder="Sem fim" value={form.installmentsTotal} onChange={(e) => set({ installmentsTotal: e.target.value })} /></Field>
            <Field label="Já pagas"><Input type="number" min="0" value={form.installmentsDone} disabled={!form.installmentsTotal} onChange={(e) => set({ installmentsDone: e.target.value })} /></Field>
          </div>
          {total > 0 && form.amountCents > 0 && <p className="mt-2 text-[14px] text-muted-foreground">Faltam {left}, {formatBRL(left * form.amountCents)} no total.</p>}
        </div>
      )}
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</Button>
        {editing && (
          <>
            {!editing.endDate && <EndFixo rec={editing} onDone={close} />}
            <ConfirmDialog title={`Apagar ${editing.description}?`} confirmLabel="Apagar"
              description="Só para conta criada por engano: ela some de todos os meses, até dos que já passaram. Os lançamentos continuam no extrato. Não dá pra desfazer."
              onConfirm={async () => { await deleteRecurrence(editing.id); close(); }}
              trigger={<Button type="button" variant="ghost" className="text-muted-foreground">Foi engano, apagar</Button>} />
          </>
        )}
      </div>
    </form>
  );
}

const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-[54px] items-center justify-between border-b border-border">
    <span className="text-muted-foreground">{label}</span><Switch checked={checked} onCheckedChange={onChange} />
  </label>
);
