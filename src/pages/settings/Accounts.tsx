// Contas e cartões da carteira. O que vem do banco só se confere; o resto dá pra mudar aqui.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFinance } from '@/contexts/FinanceContext';
import { BANK_NAME, bankKey } from '@/core';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { Fact, NavRow } from '@/components/ListRow';
import { EmptyState, PageHeader } from '@/components/PageHeader';
import { H2 } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAccountOption } from '@/hooks/use-options';
import { useLast } from '@/hooks/use-last';
import { useRun } from '@/hooks/use-run';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account } from '@/types';
import { CardUser } from '@/components/others/CardUser';
import { NameForm } from './Wallets';

export function Accounts() {
  const { accounts, spendingAccounts, cards, accountBalanceCents } = useFinance();
  const option = useAccountOption();
  const [open, setOpen] = useState<Account | null>(null);
  const [adding, setAdding] = useState(false);
  const shown = useLast(open);
  const list = (title: string, items: Account[]) => items.length > 0 && (
    <section>
      <H2>{title}</H2>
      {items.map((a) => {
        const o = option(a);
        return <NavRow key={a.id} badge={o.icon} label={o.label} onClick={() => setOpen(a)}
          hint={a.bank ? o.hint : a.kind === 'cash' ? 'Dinheiro na mão' : 'Sem banco ligado'} value={a.kind === 'card' ? undefined : formatBRL(accountBalanceCents(a.id))} />;
      })}
    </section>
  );
  return (
    <>
      <PageHeader title="Contas e cartões" back="/ajustes" action={<Button size="sm" onClick={() => setAdding(true)}>Nova</Button>} />
      {spendingAccounts.length + cards.length === 0 && <EmptyState title="Nenhuma conta ainda" hint="Conecte um banco e elas aparecem aqui sozinhas." />}
      {list('Contas', spendingAccounts)}
      {list('Cartões', cards)}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={shown ? option(shown).label : ''}>
        {shown && <AccountDetail key={shown.id} account={accounts.find((a) => a.id === shown.id) ?? shown} onDone={() => setOpen(null)} />}
      </Sheet>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Nova conta">{adding && <NewAccount onDone={() => setAdding(false)} />}</Sheet>
    </>
  );
}

function AccountDetail({ account: a, onDone }: { account: Account; onDone: () => void }) {
  const { updateAccount, deleteAccount, memberName, cardLimitCents } = useFinance();
  const card = a.kind === 'card';
  const bank = bankKey(a);
  if (a.bank) {
    const limit = card ? cardLimitCents(a.id) : null;
    return (
      <div>
        {bank !== 'outro' && <Fact label="Banco" value={BANK_NAME[bank]} />}
        {a.bank.ownerId && <Fact label="Titular" value={memberName(a.bank.ownerId)} />}
        {a.bank.number && <Fact label="Final" value={a.bank.number} />}
        {limit != null && <Fact label="Limite" value={formatBRL(limit)} />}
        {card && a.closingDay && <Fact label="Fecha perto do dia" value={a.closingDay} />}
        {card && a.dueDay && <Fact label="Vence no dia" value={a.dueDay} />}
        {card && <CardUser card={a} />}
        <p className="mt-4 text-[15px] text-muted-foreground">O banco mantém tudo isso em dia.</p>
        <Button asChild variant="secondary" className="mt-4 w-full"><Link to="/ajustes/bancos">Ver a ligação com o banco</Link></Button>
      </div>
    );
  }
  return (
    <div>
      {card ? <Button asChild variant="secondary" className="mt-2 w-full"><Link to="/cartoes">Cuidar deste cartão</Link></Button> : (
        <>
          <NameForm initial={a.name} action="Salvar" done="Nome salvo" save={(name) => updateAccount(a.id, { name })} onDone={onDone} />
          <ConfirmDialog title={`Excluir ${a.name}?`} description="Só dá pra excluir conta sem nenhum lançamento." confirmLabel="Excluir"
            onConfirm={async () => { await deleteAccount(a.id); onDone(); }} trigger={<Button variant="ghost" className="mt-2.5 w-full text-bad">Excluir</Button>} />
        </>
      )}
    </div>
  );
}

const KINDS = [['checking', 'Conta corrente'], ['cash', 'Dinheiro na mão']] as const;

function NewAccount({ onDone }: { onDone: () => void }) {
  const { addAccount } = useFinance();
  const { busy, run } = useRun();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<(typeof KINDS)[number][0]>('checking');
  return (
    <form className="space-y-5 pt-2" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await run(() => addAccount({ name: name.trim(), kind }), 'Conta criada')) onDone(); }}>
      <p className="text-muted-foreground">Se o banco pode ser <Link to="/ajustes/bancos" className="font-semibold text-foreground underline underline-offset-4">conectado</Link>, prefira: a conta se cria e se atualiza sozinha.</p>
      <div className="flex gap-2">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cn('h-11 rounded-full px-[17px] font-semibold transition-colors', kind === k ? 'bg-ink text-white' : 'bg-muted')}>{label}</button>
        ))}
      </div>
      <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid gap-2.5">
        <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Salvando…' : 'Criar conta'}</Button>
        <Button asChild variant="ghost"><Link to="/cartoes">É um cartão sem conexão</Link></Button>
      </div>
    </form>
  );
}
