import { useEffect, useRef } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { useToast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api';
import { canRetry, importNotice, isImportStale, RETRY_MS, type AutoImportResult, type ImportableAccount } from '@/lib/autoImport';

const keyFor = (walletId: string) => `carewallet:auto-import:${walletId}`;
const readAttempt = (walletId: string) => { try { return localStorage.getItem(keyFor(walletId)); } catch { return null; } };
const saveAttempt = (walletId: string) => { try { localStorage.setItem(keyFor(walletId), String(Date.now())); } catch { /* ignora */ } };

/** Ao abrir (ou voltar para) o app, importa do banco se os dados estiverem velhos. */
export function useAutoBankImport(): void {
  const { walletId, loading, reload } = useFinance();
  const { toast } = useToast();
  // o efeito só depende da carteira; as funções mudam a cada render
  const latest = useRef({ reload, toast });
  latest.current = { reload, toast };
  const checkedAt = useRef<Record<string, number>>({});
  const running = useRef(false);

  useEffect(() => {
    if (loading || !walletId) return;

    const check = async () => {
      const now = Date.now();
      if (running.current || document.visibilityState !== 'visible') return;
      if (now - (checkedAt.current[walletId] ?? 0) < RETRY_MS || !canRetry(readAttempt(walletId), now)) return;
      running.current = true;
      checkedAt.current[walletId] = now;
      let attempted = false;
      try {
        const state = await apiFetch<{ accounts: ImportableAccount[] }>(`/bank?wallet=${encodeURIComponent(walletId)}`);
        if (!isImportStale(state.accounts, now)) return;
        saveAttempt(walletId);
        attempted = true;
        const r = await apiFetch<{ import: AutoImportResult }>('/bank', {
          method: 'POST', body: JSON.stringify({ walletId, action: 'import' }),
        });
        await latest.current.reload();
        const notice = importNotice(r.import);
        if (notice) latest.current.toast({ title: notice.title, description: notice.description, variant: notice.failed ? 'destructive' : undefined });
      } catch (e) {
        // sem internet já na consulta: não há o que avisar sobre o banco
        if (!attempted) { console.warn('[auto-import]', e); return; }
        latest.current.toast({
          title: 'Não consegui atualizar os dados do banco', description: (e as Error).message, variant: 'destructive',
        });
      } finally { running.current = false; }
    };

    void check();
    const onVisible = () => { void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [walletId, loading]);
}
