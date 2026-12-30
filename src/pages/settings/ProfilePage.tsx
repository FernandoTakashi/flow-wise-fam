import { useState } from 'react';
import { LogOut } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { Field } from '@/components/Field';
import { Fact, NavRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useRun } from '@/hooks/use-run';
import { mapAuthError } from '@/lib/authErrors';
import { supabase } from '@/lib/supabase';

export function ProfilePage() {
  const { profile, updateProfile } = useFinance();
  const { busy, run } = useRun();
  const [name, setName] = useState(profile?.name ?? '');
  const [password, setPassword] = useState(false);
  const changed = name.trim() !== '' && name.trim() !== profile?.name;
  return (
    <>
      <PageHeader title="Seu perfil" back="/ajustes" />
      <form onSubmit={(e) => { e.preventDefault(); if (changed) void run(() => updateProfile({ name: name.trim() }), 'Nome salvo'); }} className="space-y-4">
        <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field>
        {changed && <Button type="submit" disabled={busy} className="w-full">{busy ? 'Salvando…' : 'Salvar'}</Button>}
      </form>
      <div className="mt-4">
        <Fact label="E-mail" value={profile?.email ?? ''} />
        <NavRow label="Trocar senha" onClick={() => setPassword(true)} />
      </div>
      <Button variant="ghost" className="mt-6 w-full text-muted-foreground" onClick={() => void supabase.auth.signOut()}><LogOut className="mr-2 h-5 w-5" />Sair da conta</Button>
      <Sheet open={password} onClose={() => setPassword(false)} title="Trocar senha">{password && <PasswordForm onDone={() => setPassword(false)} />}</Sheet>
    </>
  );
}

const MIN = 8;

function PasswordForm({ onDone }: { onDone: () => void }) {
  const { busy, run } = useRun();
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const problem = pw && pw.length < MIN ? `Use pelo menos ${MIN} caracteres.` : again && pw !== again ? 'As duas não estão iguais.' : '';
  const save = () => run(async () => {
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) throw new Error(mapAuthError(error));
  }, 'Senha trocada');
  return (
    <form className="space-y-4 pt-2" onSubmit={async (e) => { e.preventDefault(); if (await save()) onDone(); }}>
      <Field label="Nova senha"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      <Field label="Repita a nova senha"><Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
      {problem && <p role="alert" className="text-[15px] text-bad">{problem}</p>}
      <Button type="submit" className="w-full" disabled={busy || !pw || !again || !!problem}>{busy ? 'Salvando…' : 'Trocar senha'}</Button>
    </form>
  );
}
