import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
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
import { formatBRL } from '@/lib/money';
import { formatDayMonthShort } from '@/lib/dates';
import { cn, SHEET_DIALOG_CLASS } from '@/lib/utils';
import type { InvoiceView } from '@/core';
import type { Account } from '@/types';
import { CardWallet } from '@/components/bank/CardWallet';
import { UpcomingInvoices } from '@/components/bank/UpcomingInvoices';
import { CreditCard as CardIcon, Plus, Pencil, Trash2 } from 'lucide-react';

interface FormState { name: string; limitCents: number; closingDay: string; dueDay: string; }
const emptyForm = (): FormState => ({ name: '', limitCents: 0, closingDay: '', dueDay: '' });

export default function Cards() {
  const {
    loading, today, cards, spendingAccounts, members, userId, isPeriodLocked,
    addAccount, updateAccount, deleteAccount, payCardInvoice, unpayCardInvoice, setInvoiceStatus,
  } = useFinance();
  const { toast } = useToast();

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [editing, setEditing] = useState<Account | null>(null);
  const [busy, setBusy] = useState(false);
  const [payDialog, setPayDialog] = useState<{ card: Account; view: InvoiceView } | null>(null);
  const [payFrom, setPayFrom] = useState('');
  const [payer, setPayer] = useState(userId ?? '');
  const [realAmountCents, setRealAmountCents] = useState<number | null>(null);

  if (loading) return <div className="h-64 animate-pulse rounded-[18px] bg-muted" />;

  const reset = () => { setForm(emptyForm()); setEditing(null); setShowForm(false); };
  const openEdit = (c: Account) => {
    setEditing(c);
    setForm({ name: c.name, limitCents: c.creditLimitCents ?? 0, closingDay: String(c.closingDay ?? ''), dueDay: String(c.dueDay ?? '') });
    setShowForm(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || form.limitCents <= 0 || !form.closingDay || !form.dueDay) {
      toast({ title: 'Preencha todos os campos', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await updateAccount(editing.id, {
          name: form.name, creditLimitCents: form.limitCents,
          closingDay: parseInt(form.closingDay, 10), dueDay: parseInt(form.dueDay, 10),
        });
        toast({ title: 'Cartão atualizado' });
      } else {
        await addAccount({
          name: form.name, kind: 'card', creditLimitCents: form.limitCents,
          closingDay: parseInt(form.closingDay, 10), dueDay: parseInt(form.dueDay, 10),
        });
        toast({ title: 'Cartão adicionado' });
      }
      reset();
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const confirmPay = async () => {
    if (!payDialog || !payFrom) { toast({ title: 'Escolha a conta de origem', variant: 'destructive' }); return; }
    try {
      await payCardInvoice(payDialog.card.id, payDialog.view.refMonth - 1, payDialog.view.refYear, payFrom, today, payer || null, realAmountCents);
      toast({ title: 'Fatura paga' });
      setPayDialog(null);
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    }
  };

  const toggleClose = async (invoiceId: string, status: 'open' | 'closed') => {
    try {
      await setInvoiceStatus(invoiceId, status === 'open' ? 'closed' : 'open');
      toast({ title: status === 'open' ? 'Fatura fechada' : 'Fatura reaberta' });
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    }
  };

  // cartão ligado ao banco não precisa de nada disso: o banco informa
  const manualActions = (card: Account, view: InvoiceView) => {
    if (card.bank?.importFrom) return null;
    const locked = isPeriodLocked(view.refMonth - 1, view.refYear);
    return (
      <>
        {view.phase === 'paid' ? view.invoice && (
          <ConfirmDialog
            title="Estornar pagamento?"
            description="A fatura volta a ficar em aberto e o lançamento de saída é removido."
            confirmLabel="Estornar"
            onConfirm={() => unpayCardInvoice(view.invoice!.id)}
            trigger={<Button variant="outline" className="h-[46px]" disabled={locked}>Estornar pagamento</Button>}
          />
        ) : (
          <Button className="h-[46px]" disabled={locked || view.postedCents <= 0}
            onClick={() => { setPayDialog({ card, view }); setPayFrom(spendingAccounts[0]?.id ?? ''); setPayer(userId ?? ''); setRealAmountCents(null); }}>
            Pagar fatura
          </Button>
        )}
        {view.invoice && view.phase !== 'paid' && (
          <Button variant="outline" className="h-[46px]" disabled={locked}
            onClick={() => toggleClose(view.invoice!.id, view.invoice!.status as 'open' | 'closed')}>
            {view.invoice.status === 'closed' ? 'Reabrir fatura' : 'Fechar fatura'}
          </Button>
        )}
        <Button variant="outline" size="icon" className="h-[46px] w-[46px]" aria-label="Editar cartão" onClick={() => openEdit(card)}>
          <Pencil className="h-4 w-4" />
        </Button>
        <ConfirmDialog
          title="Excluir cartão?"
          description="Só é possível se não houver lançamentos nele."
          confirmLabel="Excluir"
          onConfirm={() => deleteAccount(card.id)}
          trigger={<Button variant="ghost" size="icon" aria-label="Excluir cartão" className="h-[46px] w-[46px] text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></Button>}
        />
      </>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cartões"
        subtitle="Faturas e limites de hoje"
        action={<Button variant="outline" onClick={() => { setEditing(null); setForm(emptyForm()); setShowForm(true); }}><Plus className="mr-2 h-4 w-4" /> Novo cartão</Button>}
      />

      <OnboardingTip pageKey="cartoes" title="Faturas direto do banco">
        Fechamento, vencimento, total, pagamento e limite vêm do banco. Toque em um cartão para ver as faturas e as compras.
      </OnboardingTip>

      {cards.length === 0 ? (
        <EmptyState icon={<CardIcon className="h-10 w-10" />} title="Nenhum cartão cadastrado"
          hint="Conecte o banco em Ajustes › Integrações, ou adicione um cartão aqui." />
      ) : (
        <div className="grid items-start gap-x-14 gap-y-9 pt-2 lg:grid-cols-[400px_minmax(0,1fr)]">
          <CardWallet bare actions={manualActions} />
          <UpcomingInvoices />
        </div>
      )}

      <Dialog open={showForm} onOpenChange={(o) => (o ? setShowForm(true) : reset())}>
        <DialogContent className={cn("sm:max-w-md", SHEET_DIALOG_CLASS)}>
          <DialogHeader><DialogTitle>{editing ? 'Editar cartão' : 'Novo cartão'}</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Nome</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Ex: Nubank" required />
            </div>
            <div className="space-y-1.5">
              <Label>Limite</Label>
              <MoneyInput valueCents={form.limitCents} onChangeCents={(c) => setForm((f) => ({ ...f, limitCents: c }))} required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Dia de fechamento</Label>
                <Input type="number" min="1" max="31" value={form.closingDay}
                  onChange={(e) => setForm((f) => ({ ...f, closingDay: e.target.value }))} required />
              </div>
              <div className="space-y-1.5">
                <Label>Dia de vencimento</Label>
                <Input type="number" min="1" max="31" value={form.dueDay}
                  onChange={(e) => setForm((f) => ({ ...f, dueDay: e.target.value }))} required />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={reset}>Cancelar</Button>
              <Button type="submit" disabled={busy}>{busy ? 'Salvando…' : editing ? 'Salvar' : 'Adicionar'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!payDialog} onOpenChange={(o) => !o && setPayDialog(null)}>
        <DialogContent className={cn("sm:max-w-md", SHEET_DIALOG_CLASS)}>
          <DialogHeader><DialogTitle>Pagar fatura de {payDialog?.card.name}, vence {payDialog && formatDayMonthShort(payDialog.view.dueISO)}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-lg bg-muted/50 p-2 text-center text-sm">Lançado no app: <strong className="tabular-nums">{payDialog && formatBRL(payDialog.view.postedCents)}</strong></div>

            <div className="space-y-1.5">
              <Label>Valor real da fatura</Label>
              <MoneyInput valueCents={realAmountCents ?? payDialog?.view.postedCents ?? 0} onChangeCents={setRealAmountCents} />
              {payDialog && realAmountCents != null && realAmountCents !== payDialog.view.postedCents && (
                <p className={cn('text-[12px] font-medium', realAmountCents > payDialog.view.postedCents ? 'text-red-600' : 'text-emerald-600')}>
                  Diferença de {formatBRL(Math.abs(realAmountCents - payDialog.view.postedCents))} — vou lançar um "Ajuste de fatura" automático pra fechar certinho.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Pagar com</Label>
              <Select value={payFrom} onValueChange={setPayFrom}>
                <SelectTrigger><SelectValue placeholder="Conta de origem" /></SelectTrigger>
                <SelectContent>{spendingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Quem pagou</Label>
              <Select value={payer} onValueChange={setPayer}>
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>{members.map((m) => <SelectItem key={m.userId} value={m.userId}>{m.profile?.name ?? '—'}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayDialog(null)}>Cancelar</Button>
            <Button onClick={confirmPay}>Confirmar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
