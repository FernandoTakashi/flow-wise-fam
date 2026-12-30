// Salvar com aviso: trava o botão, confirma ou diz o que deu errado. Devolve se deu certo.
import { useState } from 'react';
import { useToast } from './use-toast';

export function useRun(): { busy: boolean; run: (fn: () => Promise<unknown>, done: string) => Promise<boolean> } {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); toast({ title: done }); return true; }
    catch (err) { toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); return false; }
    finally { setBusy(false); }
  };
  return { busy, run };
}
