import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Field';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/Row';
import { Sheet } from '@/components/Sheet';
import { firstName } from '@/components/bank/names';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRun } from '@/hooks/use-run';

export function People() {
  const { members, role, userId, wallet, removeMember } = useFinance();
  const [inviting, setInviting] = useState(false);
  const owner = role === 'owner';
  return (
    <>
      <PageHeader title="Pessoas" back="/ajustes" subtitle={`Quem vê e cuida de ${wallet?.name ?? 'esta carteira'}.`}
        action={owner && <Button size="sm" onClick={() => setInviting(true)}>Convidar</Button>} />
      {members.map((m) => {
        const name = m.profile?.name ?? '—';
        return (
          <div key={m.userId} className="flex min-h-[66px] items-center gap-[13px] border-b border-border py-2.5">
            <Badge name={name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name}{m.userId === userId && <span className="font-medium text-muted-foreground">, você</span>}</span>
              <span className="block truncate text-[14px] text-muted-foreground">{[m.role === 'owner' ? 'criou a carteira' : '', m.profile?.email].filter(Boolean).join(', ')}</span>
            </span>
            {owner && m.userId !== userId && (
              <ConfirmDialog title={`Tirar ${firstName(name)} da carteira?`} description="A pessoa deixa de ver esta carteira. Os lançamentos dela continuam aqui." confirmLabel="Tirar"
                onConfirm={() => removeMember(m.userId)} trigger={<Button size="sm" variant="ghost" className="shrink-0 text-muted-foreground">Tirar</Button>} />
            )}
          </div>
        );
      })}
      <Sheet open={inviting} onClose={() => setInviting(false)} title="Convidar">{inviting && <Invite onDone={() => setInviting(false)} />}</Sheet>
    </>
  );
}

function Invite({ onDone }: { onDone: () => void }) {
  const { addMemberByEmail } = useFinance();
  const { busy, run } = useRun();
  const [email, setEmail] = useState('');
  return (
    <form className="space-y-4 pt-2" onSubmit={async (e) => { e.preventDefault(); if (await run(() => addMemberByEmail(email.trim()), 'Já pode entrar na carteira')) onDone(); }}>
      <Field label="E-mail da pessoa" hint="Ela precisa ter criado a conta no app antes."><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Button type="submit" className="w-full" disabled={busy || !email.trim()}>{busy ? 'Convidando…' : 'Convidar'}</Button>
    </form>
  );
}
