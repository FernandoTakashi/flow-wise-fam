// O que se repete todo mês. Quando o banco registra, a conta fixa se marca sozinha.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field, RowSelect } from '@/components/Field';
import { FixoSheet, type FixoRef } from '@/components/FixoSheet';
import { MoneyInput } from '@/components/MoneyInput';
import { EmptyState, PageHeader, PageLoading } from '@/components/PageHeader';
import { H2, Row } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { accountLabel, bankKey, type OccurrenceView } from '@/core';
import { dayOfMonthISO, formatDayMonthShort } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { CategoryKind, Recurrence } from '@/types';

interface FormState {
  description: string; kind: CategoryKind; amountCents: number;
  categoryId: string; accountId: string; day: string;
  autopay: boolean; variableAmount: boolean; shared: boolean;
  installmentsTotal: string; installmentsDone: string;
}
const EMPTY: FormState = {
  description: '', kind: 'expense', amountCents: 0, categoryId: '', accountId: '',
  day: '5', autopay: false, variableAmount: false, shared: false, installmentsTotal: '', installmentsDone: '0',
};
const formOf = (r: Recurrence): FormState => ({
  description: r.description, kind: r.kind, amountCents: r.amountCents,
  categoryId: r.categoryId ?? '', accountId: r.accountId ?? '',
  day: String(r.day), autopay: r.autopay, variableAmount: r.variableAmount, shared: r.shared,
  installmentsTotal: r.installmentsTotal ? String(r.installmentsTotal) : '', installmentsDone: String(r.installmentsDone ?? 0),
});

export default function Recurrences() {
  const { loading, today, selectedMonth, recurrences, recurrenceOccurrences, accounts, isPeriodLocked } = useFinance();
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

  const { bills, incomes } = useMemo(() => {
    const all = recurrenceOccurrences(month, year).sort((a, b) =>
      Number(a.status === 'paid') - Number(b.status === 'paid') || a.dueDateISO.localeCompare(b.dueDateISO));
    return { bills: all.filter((o) => o.recurrence.kind === 'expense'), incomes: all.filter((o) => o.recurrence.kind === 'income') };
  }, [recurrenceOccurrences, month, year]);

  if (loading) return <PageLoading />;
  const locked = isPeriodLocked(month, year);
  const accountOf = (id?: string | null) => accounts.find((a) => a.id === id);

  const list = (title: string, items: OccurrenceView[]) => {
    if (items.length === 0) return null;
    const open = items.filter((o) => o.status !== 'paid').reduce((s, o) => s + o.amountCents, 0);
    return (
      <section>
        <H2 aside={formatBRL(items.reduce((s, o) => s + o.amountCents, 0))}>{title}</H2>
        <p className="mb-1 text-[15px] text-muted-foreground">{open > 0 ? `Falta ${formatBRL(open)}` : 'Tudo resolvido neste mês'}</p>
        {items.map((o) => {
          const income = o.recurrence.kind === 'income'; const paid = o.status === 'paid';
          const account = accountOf(o.recurrence.accountId);
          const bank = account ? bankKey(account) : 'outro';
          const late = !paid && !o.onCard && o.dueDateISO < today;
          const state = !paid ? `${income ? (late ? 'era pra entrar' : 'entra') : late ? 'venceu' : 'vence'} ${formatDayMonthShort(o.dueDateISO)}`
            : o.amountCents === 0 ? 'não teve' : income ? 'recebido' : o.onCard ? 'na fatura' : 'pago';
          return (
            <Row key={o.recurrence.id} bank={bank === 'outro' ? undefined : bank} name={o.recurrence.description}
              sub={[state, o.installmentsTotal && o.installmentNo != null && `${o.installmentNo} de ${o.installmentsTotal}`].filter(Boolean).join(', ')}
              late={late} extra={paid && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-good" />}
              tone={paid ? 'soft' : income ? 'in' : undefined} value={formatBRL(o.amountCents)}
              onClick={() => setFixo({ occ: o, month, year })} />
          );
        })}
      </section>
    );
  };

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Contas fixas" month action={!locked && <Button size="sm" onClick={() => setForm({ rec: null })}>Nova</Button>} />
      {bills.length + incomes.length === 0 && <EmptyState title="Nenhuma conta fixa neste mês" hint="Salário, aluguel, assinaturas: o que se repete todo mês." />}
      {list('Saídas', bills)}
      {list('Entradas', incomes)}

      <FixoSheet fixo={fixo} onClose={() => setFixo(null)} />
      <Sheet open={!!form} onClose={() => setForm(null)} title={form?.rec ? 'Editar conta fixa' : 'Nova conta fixa'}>
        {form && <RecurrenceForm key={form.rec?.id ?? 'nova'} rec={form.rec} close={() => setForm(null)} />}
      </Sheet>
    </div>
  );
}

function RecurrenceForm({ rec: editing, close }: { rec: Recurrence | null; close: () => void }) {
  const {
    selectedMonth: { month, year }, spendingAccounts, cards, activeCategories, members,
    addRecurrence, updateRecurrence, deleteRecurrence,
  } = useFinance();
  const { toast } = useToast();
  const [form, setForm] = useState<FormState>(() => (editing ? formOf(editing) : EMPTY));
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const expense = form.kind === 'expense';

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
    { value: '', label: expense ? 'Escolher' : 'Qualquer conta' },
    ...(expense ? cards : []).map((a) => ({ value: a.id, label: `Cartão ${accountLabel(a)}` })),
    ...spendingAccounts.map((a) => ({ value: a.id, label: a.name })),
  ];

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
        <RowSelect label="Categoria" value={form.categoryId} onChange={(v) => set({ categoryId: v })}
          options={[{ value: '', label: 'Sem categoria' }, ...activeCategories.filter((c) => c.kind === form.kind).map((c) => ({ value: c.id, label: c.name }))]} />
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
          <ConfirmDialog title={`Excluir ${editing.description}?`} description="Os lançamentos que já existem continuam no extrato." confirmLabel="Excluir"
            onConfirm={async () => { await deleteRecurrence(editing.id); close(); }}
            trigger={<Button type="button" variant="ghost" className="text-bad">Excluir</Button>} />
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
