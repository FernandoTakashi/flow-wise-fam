// Conectar o bot do Telegram — usado em Ajustes › Telegram e no
// passo de bot do onboarding guiado. Em arquivo próprio (não em Settings.tsx)
// pra não puxar a página inteira de Ajustes pro bundle de quem só precisa
// deste cartão (o onboarding carrega no primeiro login, antes de qualquer
// lazy-load de página).
import { useState, useEffect, useRef, useCallback } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useToast } from '@/hooks/use-toast';
import { newId } from '@/lib/utils';
import { Copy, Send, CheckCircle2 } from 'lucide-react';

interface ChatLinkRow { id: string; external_id: string }

export function TelegramIntegration() {
  const { userId, walletId, wallet } = useFinance();
  const { toast } = useToast();
  const botUser = import.meta.env.VITE_TELEGRAM_BOT_USERNAME as string | undefined;

  const [link, setLink] = useState<ChatLinkRow | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const refresh = useCallback(async () => {
    if (!userId || !walletId) return;
    const { data } = await supabase
      .from('chat_links')
      .select('id, external_id')
      .eq('provider', 'telegram').eq('user_id', userId).eq('wallet_id', walletId)
      .maybeSingle();
    setLink((data as ChatLinkRow) ?? null);
    setLoading(false);
  }, [userId, walletId]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Enquanto houver token pendente, verifica a cada 3s se o vínculo foi criado.
  useEffect(() => {
    if (!token) return;
    pollRef.current = setInterval(() => { void refresh(); }, 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [token, refresh]);

  useEffect(() => { if (link && token) setToken(null); }, [link, token]);

  const generate = async () => {
    if (!userId || !walletId) return;
    setBusy(true);
    try {
      // 32 chars hex — bem abaixo do limite de 64 do parâmetro start do Telegram
      const t = newId().replace(/-/g, '');
      const { error } = await supabase.from('chat_link_tokens').insert({
        token: t, provider: 'telegram', user_id: userId, wallet_id: walletId,
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (error) throw error;
      setToken(t);
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const disconnect = async () => {
    if (!link) return;
    setBusy(true);
    try {
      await supabase.from('chat_links').delete().eq('id', link.id);
      setLink(null);
      toast({ title: 'Telegram desconectado' });
    } catch (err) {
      toast({ title: 'Erro', description: (err as Error).message, variant: 'destructive' });
    } finally { setBusy(false); }
  };

  const deepLink = botUser && token ? `https://t.me/${botUser}?start=${token}` : null;

  if (!botUser) return <p className="rounded-[20px] bg-muted p-5">O bot ainda não foi ligado a este app (falta VITE_TELEGRAM_BOT_USERNAME).</p>;
  if (loading) return <div className="h-24 animate-pulse rounded-[20px] bg-muted" />;
  if (link) {
    return (
      <div className="space-y-4">
        <p className="flex items-center gap-2 font-semibold text-good"><CheckCircle2 className="h-5 w-5 shrink-0" />Conectado a @{botUser}</p>
        <p className="text-muted-foreground">Chegam no seu chat os lembretes das contas de {wallet?.name}, um resumo com dicas toda segunda e um aviso quando o dinheiro está acabando ou um banco para de mandar os lançamentos. Dá também para perguntar, como em <strong className="text-foreground">quanto foi de Uber desde novembro?</strong></p>
        <ConfirmDialog title="Desconectar o Telegram?" description="Os lembretes e as dicas param de chegar. Dá para conectar de novo quando quiser." confirmLabel="Desconectar" onConfirm={disconnect}
          trigger={<Button variant="secondary" className="w-full" disabled={busy}>Desconectar</Button>} />
      </div>
    );
  }
  if (deepLink) {
    return (
      <div className="space-y-4">
        <p className="text-muted-foreground">Abra o link no celular que tem o Telegram e toque em <strong className="text-foreground">Iniciar</strong>. Ele vale por 10 minutos.</p>
        <div className="grid gap-2.5">
          <Button asChild><a href={deepLink} target="_blank" rel="noreferrer"><Send className="mr-2 h-5 w-5" />Abrir o Telegram</a></Button>
          <Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(deepLink); toast({ title: 'Link copiado' }); }}><Copy className="mr-2 h-5 w-5" />Copiar o link</Button>
        </div>
        <p role="status" className="text-[15px] text-muted-foreground">Esperando a confirmação do bot…</p>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground">Receba os lembretes das contas, dicas de economia e quanto ainda dá para gastar em {wallet?.name}.</p>
      <Button className="w-full" disabled={busy} onClick={generate}>{busy ? 'Gerando…' : 'Conectar meu Telegram'}</Button>
    </div>
  );
}
