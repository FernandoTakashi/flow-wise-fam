// Rede de segurança da rotina diária: ao abrir o app com dados antigos, importa
// do banco sozinho. Aqui ficam só as decisões (puras); a chamada está no hook.
export const STALE_MS = 12 * 60 * 60_000;
/** Depois de uma tentativa (certa ou errada), espera isso antes da próxima. */
export const RETRY_MS = 60 * 60_000;

export interface ImportableAccount { account_id: string | null; import_from: string | null; last_import_at: string | null }
export interface AutoImportResult { created: number; errors: string[] }

/** Alguma conta que recebe lançamentos do banco está há mais de 12 h sem importar? */
export function isImportStale(accounts: ImportableAccount[], nowMs: number): boolean {
  return accounts.some((a) => a.account_id && a.import_from
    && (!a.last_import_at || nowMs - Date.parse(a.last_import_at) > STALE_MS));
}

export function canRetry(lastAttempt: string | null, nowMs: number): boolean {
  const last = Number(lastAttempt);
  // relógio do aparelho pode ter voltado: tentativa "no futuro" não trava pra sempre
  return !last || last > nowMs || nowMs - last > RETRY_MS;
}

/** Aviso depois de importar; null = nada que valha interromper a pessoa. */
export function importNotice(r: AutoImportResult): { title: string; description?: string; failed: boolean } | null {
  if (r.errors.length > 0) {
    return { title: 'Parte dos dados do banco não entrou', description: r.errors[0], failed: true };
  }
  if (r.created === 0) return null;
  return { title: r.created === 1 ? '1 lançamento novo do banco' : `${r.created} lançamentos novos do banco`, failed: false };
}
