import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { supabase } from '@/lib/supabase';
import { mapAuthError } from '@/lib/authErrors';
import { PageHeader, EmptyState } from '@/components/PageHeader';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { TelegramIntegration } from '@/components/TelegramIntegration';
import { BankConnections } from '@/components/BankConnections';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useToast } from '@/hooks/use-toast';
import { formatBRL } from '@/lib/money';
import { MONTHS_PT } from '@/lib/dates';
import type { Account, Category, CategoryKind } from '@/types';
import { cn } from '@/lib/utils';
import { Plus, Trash2, Pencil, Check, X, LogOut } from 'lucide-react';

const TABS = ['perfil', 'carteiras', 'contas', 'categorias', 'membros', 'períodos', 'integrações'] as const;
type Tab = typeof TABS[number];
const TAB_LABEL: Record<Tab, string> = {
  perfil: 'Perfil', carteiras: 'Carteiras', contas: 'Contas', categorias: 'Categorias', membros: 'Membros', 'períodos': 'Períodos', 'integrações': 'Bancos e Telegram',
};

export default function Settings() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) ?? 'perfil';
  const setTab = (t: string) => setParams({ tab: t }, { replace: true });

  return (
    <div className="mx-auto lg:max-w-[720px]">
      <PageHeader title="Ajustes" />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t} ref={(el) => { if (t === tab && el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - 60; }}>{TAB_LABEL[t]}</TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="perfil"><ProfileTab /></TabsContent>
        <TabsContent value="carteiras"><WalletsTab /></TabsContent>
        <TabsContent value="contas"><AccountsTab /></TabsContent>
        <TabsContent value="categorias"><CategoriesTab /></TabsContent>
        <TabsContent value="membros"><MembersTab /></TabsContent>
        <TabsContent value="períodos"><PeriodsTab /></TabsContent>
        <TabsContent value="integrações" className="space-y-10"><BankConnections /><TelegramIntegration /></TabsContent>
      </Tabs>
    </div>
  );
}

// --- Perfil ---------------------------------------------------------------
function ProfileTab() {
  const { profile, updateProfile } = useFinance();
  const { toast } = useToast();
  const [name, setName] = useState(profile?.name ?? '');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      await updateProfile({ name });
      toast({ title: 'Salvo' });
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <Card><CardContent className="space-y-5">
      <div className="space-y-1.5">
        <Label>Nome</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label>E-mail</Label>
        <Input value={profile?.email ?? ''} disabled />
      </div>
      <Button onClick={save} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</Button>

      <ChangePassword />

      <div className="pt-5">
        <Button variant="outline" className="w-full text-muted-foreground sm:w-auto"
          onClick={() => void supabase.auth.signOut()}>
          <LogOut className="mr-2 h-4 w-4" /> Sair da conta
        </Button>
      </div>
    </CardContent></Card>
  );
}

function ChangePassword() {
  const { toast } = useToast();
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (pw.length < 8) { toast({ title: 'Senha muito curta', description: 'Use pelo menos 8 caracteres.', variant: 'destructive' }); return; }
    if (pw !== pw2) { toast({ title: 'As senhas não conferem', variant: 'destructive' }); return; }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      toast({ title: 'Senha atualizada' });
      setPw(''); setPw2('');
    } catch (err) {
      toast({ title: 'Erro', description: mapAuthError(err as { message?: string }), variant: 'destructive' });
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-3 pt-5">
      <h2 className="text-[20px]">Trocar senha</h2>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs">Nova senha</Label>
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="mín. 8 caracteres" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">Repetir</Label>
          <Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>
      </div>
      <Button variant="outline" onClick={save} disabled={busy || !pw}>{busy ? 'Salvando…' : 'Trocar senha'}</Button>
    </div>
  );
}

// --- Carteiras -----------------------------------------------------------
function WalletsTab() {
  const { wallets, walletId, wallet, role, createWallet, renameWallet, deleteWallet, setWallet } = useFinance();
  const { toast } = useToast();
  const [newName, setNewName] = useState('');
  const [rename, setRename] = useState(wallet?.name ?? '');
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast({ title: ok }); }
    catch (err) { toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-10">
      <Card><CardHeader><CardTitle>Carteira atual</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Input value={rename} onChange={(e) => setRename(e.target.value)} placeholder={wallet?.name} />
            <Button variant="outline" disabled={busy || role !== 'owner' || !rename}
              onClick={() => walletId && run(() => renameWallet(walletId, rename), 'Renomeada')}>Renomear</Button>
          </div>
          {role !== 'owner' && <p className="text-xs text-muted-foreground">Só o dono pode renomear ou excluir.</p>}
          {wallets.length > 1 && role === 'owner' && (
            <ConfirmDialog
              title={`Excluir "${wallet?.name}"?`}
              description="Todos os lançamentos, contas e categorias desta carteira serão apagados."
              confirmLabel="Excluir carteira"
              onConfirm={() => walletId && deleteWallet(walletId)}
              trigger={<Button variant="outline" className="text-destructive"><Trash2 className="mr-2 h-4 w-4" /> Excluir carteira</Button>}
            />
          )}
        </CardContent>
      </Card>

      <Card><CardHeader><CardTitle>Suas carteiras</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {wallets.map((w) => (
            <button key={w.id} onClick={() => setWallet(w.id)}
              className="flex min-h-[54px] w-full items-center justify-between border-b border-border text-left">
              <span className="font-semibold">{w.name}</span>
              {w.id === walletId && <Badge>atual</Badge>}
            </button>
          ))}
          <div className="flex gap-2 pt-2">
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nome da nova carteira" />
            <Button disabled={busy || !newName}
              onClick={() => run(async () => { await createWallet(newName); setNewName(''); }, 'Carteira criada')}>
              <Plus className="mr-2 h-4 w-4" /> Criar
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// --- Contas ------------------------------------------------------------
function AccountsTab() {
  const { accounts, accountBalanceCents, addAccount, updateAccount, deleteAccount } = useFinance();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'cash' | 'checking'>('checking');
  const [busy, setBusy] = useState(false);
  const nonCard = accounts.filter((a) => a.kind !== 'card');

  const add = async () => {
    if (!name) return;
    setBusy(true);
    try {
      await addAccount({ name, kind });
      setName('');
      toast({ title: 'Conta criada' });
    } catch (err) { toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-10">
      <Card><CardHeader><CardTitle>Contas de dinheiro</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {nonCard.map((a) => (
            <AccountRow key={a.id} account={a} balance={accountBalanceCents(a.id)}
              onSave={(patch) => updateAccount(a.id, patch)} onDelete={() => deleteAccount(a.id)} />
          ))}
          <div className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-3">
            <Input placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} className="sm:col-span-2" />
            <Select value={kind} onValueChange={(v) => setKind(v as 'cash' | 'checking')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="checking">Conta corrente</SelectItem>
                <SelectItem value="cash">Dinheiro</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={add} disabled={busy || !name}><Plus className="mr-2 h-4 w-4" /> Adicionar conta</Button>
          <p className="text-[11px] text-muted-foreground">Tem cartão que não vem do banco? <Link to="/cartoes" className="font-semibold text-foreground underline underline-offset-4">Cuidar dos cartões</Link></p>
        </CardContent>
      </Card>
    </div>
  );
}

function AccountRow({ account, balance, onSave, onDelete }: {
  account: Account; balance: number;
  onSave: (patch: { name?: string }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(account.name);

  const save = async () => {
    try { await onSave({ name }); setEdit(false); toast({ title: 'Conta atualizada' }); }
    catch (err) { toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' }); }
  };

  if (edit) {
    return (
      <div className="flex items-center gap-2 border-b border-border pb-3">
        <Input value={name} onChange={(e) => setName(e.target.value)} className="flex-1" />
        <Button size="icon" onClick={save}><Check className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" onClick={() => setEdit(false)}><X className="h-4 w-4" /></Button>
      </div>
    );
  }
  return (
    <div className="flex min-h-[62px] items-center justify-between border-b border-border">
      <div>
        <div className="font-semibold">{account.name}</div>
        <div className="text-[11px] text-muted-foreground">{account.kind === 'cash' ? 'Dinheiro' : 'Conta corrente'}, {formatBRL(balance)}</div>
      </div>
      <div className="flex gap-1">
        <Button size="icon" variant="ghost" onClick={() => setEdit(true)}><Pencil className="h-[18px] w-[18px]" /></Button>
        <ConfirmDialog title="Excluir conta?" description="Só funciona se não houver lançamentos nela."
          confirmLabel="Excluir" onConfirm={onDelete}
          trigger={<Button size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-[18px] w-[18px]" /></Button>} />
      </div>
    </div>
  );
}

// --- Categorias -----------------------------------------------------
function CategoriesTab() {
  const { categories, addCategory, updateCategory, deleteCategory } = useFinance();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<CategoryKind>('expense');

  const add = async () => {
    if (!name) return;
    try { await addCategory({ name, kind }); setName(''); toast({ title: 'Categoria criada' }); }
    catch (err) { toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' }); }
  };

  const groups: { key: CategoryKind; label: string }[] = [
    { key: 'expense', label: 'Saídas' }, { key: 'income', label: 'Entradas' },
  ];

  return (
    <Card><CardContent className="space-y-5">
      {groups.map((g) => (
        <div key={g.key}>
          <h2 className="mb-3 text-[20px]">{g.label}</h2>
          <div className="flex flex-wrap gap-2">
            {categories.filter((c) => c.kind === g.key && !c.archived).map((c) => (
              <CategoryChip key={c.id} category={c}
                onRename={(n) => updateCategory(c.id, { name: n })}
                onDelete={() => deleteCategory(c.id)} />
            ))}
            {categories.filter((c) => c.kind === g.key && !c.archived).length === 0 && (
              <span className="text-xs text-muted-foreground">Nenhuma.</span>
            )}
          </div>
        </div>
      ))}
      <div className="flex gap-2 pt-5">
        <Input placeholder="Nova categoria" value={name} onChange={(e) => setName(e.target.value)} />
        <Select value={kind} onValueChange={(v) => setKind(v as CategoryKind)}>
          <SelectTrigger className="w-[118px] shrink-0"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="expense">Saída</SelectItem>
            <SelectItem value="income">Entrada</SelectItem>
          </SelectContent>
        </Select>
        <Button size="icon" className="h-12 w-12 shrink-0" aria-label="Criar categoria" onClick={add} disabled={!name}><Plus className="h-5 w-5" /></Button>
      </div>
    </CardContent></Card>
  );
}

function CategoryChip({ category, onRename, onDelete }: {
  category: Category; onRename: (n: string) => Promise<void>; onDelete: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(category.name);

  if (edit) {
    return (
      <span className="inline-flex h-11 items-center gap-1 rounded-full bg-muted pl-4 pr-1">
        <input value={name} onChange={(e) => setName(e.target.value)} className="w-28 bg-transparent text-[16px] outline-none" autoFocus />
        <button aria-label="Salvar" className="flex h-11 w-9 items-center justify-center" onClick={async () => { try { await onRename(name); setEdit(false); } catch (e) { toast({ title: 'Erro', description: (e as Error).message, variant: 'destructive' }); } }}>
          <Check className="h-[18px] w-[18px] text-good" />
        </button>
        <button aria-label="Cancelar" className="flex h-11 w-9 items-center justify-center" onClick={() => { setName(category.name); setEdit(false); }}><X className="h-[18px] w-[18px]" /></button>
      </span>
    );
  }
  return (
    <span className="inline-flex h-11 items-center rounded-full bg-muted pl-4 pr-1.5 font-medium">
      {category.name}
      <button aria-label={`Renomear ${category.name}`} onClick={() => setEdit(true)} className="ml-1 flex h-11 w-8 items-center justify-center text-muted-foreground hover:text-foreground"><Pencil className="h-4 w-4" /></button>
      <ConfirmDialog title={`Excluir "${category.name}"?`}
        description="Se houver lançamentos usando ela, será apenas arquivada."
        confirmLabel="Excluir" onConfirm={onDelete}
        trigger={<button aria-label={`Excluir ${category.name}`} className="flex h-11 w-8 items-center justify-center text-muted-foreground hover:text-destructive"><Trash2 className="h-4 w-4" /></button>} />
    </span>
  );
}

// --- Membros ------------------------------------------------------
function MembersTab() {
  const { members, role, userId, wallet, addMemberByEmail, removeMember } = useFinance();
  const { toast } = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const invite = async () => {
    if (!email) return;
    setBusy(true);
    try { await addMemberByEmail(email); setEmail(''); toast({ title: 'Membro adicionado' }); }
    catch (err) { toast({ title: 'Não foi possível', description: (err as Error).message, variant: 'destructive' }); }
    finally { setBusy(false); }
  };

  const initials = (name?: string | null) => (name ?? '?')
    .split(' ').filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Membros</CardTitle>
        <p className="text-[12px] text-muted-foreground">Quem participa de {wallet?.name ?? 'esta carteira'}</p>
      </CardHeader>
      <CardContent>
        {members.map((m) => (
          <div key={m.userId} className="flex items-center justify-between gap-3 border-b border-border py-[13px]">
            <div className="flex min-w-0 items-center gap-3">
              <div className={cn(
                'flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold',
                m.role === 'owner' ? 'bg-ink text-white' : 'bg-muted',
              )}>
                {initials(m.profile?.name)}
              </div>
              <div className="min-w-0">
                <div className="truncate text-[14px] font-semibold text-foreground">
                  {m.profile?.name ?? '—'} {m.userId === userId && <span className="text-[11.5px] font-normal text-muted-foreground">(você)</span>}
                </div>
                <div className="truncate text-[11.5px] text-[#7E6E66]">{m.profile?.email}</div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[15px] text-muted-foreground">
                {m.role === 'owner' ? 'Dono' : 'Membro'}
              </span>
              {role === 'owner' && m.userId !== userId && (
                <ConfirmDialog title="Remover membro?" confirmLabel="Remover"
                  onConfirm={() => removeMember(m.userId)}
                  trigger={<Button size="icon" variant="ghost" className="text-muted-foreground hover:text-destructive"><Trash2 className="h-[18px] w-[18px]" /></Button>} />
              )}
            </div>
          </div>
        ))}
        {role === 'owner' && (
          <div className="pt-5">
            <div className="flex gap-2">
              <Input type="email" placeholder="e-mail de quem já tem conta" value={email}
                onChange={(e) => setEmail(e.target.value)} />
              <Button onClick={invite} disabled={busy || !email}
                className="shrink-0">Convidar</Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">A pessoa precisa ter criado uma conta no app antes.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// --- Períodos ----------------------------------------------------
function PeriodsTab() {
  const { periodLocks, role, lockPeriod, unlockPeriod, today } = useFinance();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const now = new Date(today + 'T00:00:00');
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();

  const months: { month: number; year: number }[] = [];
  for (let i = 0; i < 14; i += 1) {
    const d = new Date(curYear, curMonth - i, 1);
    months.push({ month: d.getMonth(), year: d.getFullYear() });
  }

  const toggle = async (month: number, year: number, locked: boolean) => {
    setBusy(`${year}-${month}`);
    try {
      if (locked) await unlockPeriod(month, year);
      else await lockPeriod(month, year);
      toast({ title: locked ? 'Mês reaberto' : 'Mês fechado' });
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(null); }
  };

  return (
    <div>
      <h2 className="text-[20px]">Fechar meses</h2>
      <p className="mt-1 text-muted-foreground">
        Mês fechado não muda mais: serve para congelar o que você já conferiu com o banco. Dá para reabrir quando quiser.
      </p>
      {role !== 'owner' && <p className="mt-2 font-semibold">Só o dono da carteira pode fechar ou reabrir.</p>}
      <ul className="mt-3">
        {(showAll ? months : months.slice(0, 4)).map(({ month, year }) => {
          const locked = periodLocks.some((l) => l.refMonth === month + 1 && l.refYear === year);
          const key = `${year}-${month}`;
          return (
            <li key={key} className="flex min-h-[62px] items-center justify-between border-b border-border">
              <span><span className="font-semibold">{MONTHS_PT[month]}</span> <span className="text-muted-foreground">{year}{locked && ', fechado'}</span></span>
              {role === 'owner' && (
                <Button size="sm" variant={locked ? 'secondary' : 'default'} disabled={busy === key} onClick={() => toggle(month, year, locked)}>
                  {locked ? 'Reabrir' : 'Fechar'}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!showAll && <Button variant="secondary" size="sm" className="mt-4" onClick={() => setShowAll(true)}>Ver mais meses</Button>}
    </div>
  );
}
