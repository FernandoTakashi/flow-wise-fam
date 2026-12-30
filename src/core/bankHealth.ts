// Se um banco conectado parou de mandar os lançamentos, e o que fazer. A tela de Ajustes e o
// aviso no Telegram dizem a mesma coisa.

export interface BankRead {
  status: string | null;
  consentExpiresAt: string | null;
  /** a última leitura que deu certo */
  lastSyncedAt: string | null;
}
export interface BankProblem {
  kind: 'reading' | 'unfinished' | 'waiting' | 'expired' | 'expiring' | 'unknown' | 'stale';
  text: string;
}

const DAY_MS = 86_400_000;
/** com quantos dias de antecedência avisar que a autorização vai vencer */
const WARN_DAYS = 30;
/** o banco é lido uma vez por dia; passou disso, alguma coisa parou */
const STALE_DAYS = 3;

const EXPIRED: BankProblem = { kind: 'expired', text: 'A autorização venceu. Renove no Pluggy Passport.' };
const BY_STATUS: Record<string, BankProblem> = {
  UPDATING: { kind: 'reading', text: 'O banco está sendo lido agora.' },
  OUTDATED: { kind: 'unfinished', text: 'A última leitura não terminou. Tente atualizar.' },
  WAITING_USER_INPUT: { kind: 'waiting', text: 'O banco está esperando uma confirmação sua no Pluggy Passport.' },
  LOGIN_ERROR: EXPIRED,
};

/** Só o que pede alguma ação da pessoa; em dia não precisa dizer nada. */
export function bankProblem(c: BankRead, nowMs: number): BankProblem | null {
  const consentDays = c.consentExpiresAt ? Math.floor((Date.parse(c.consentExpiresAt) - nowMs) / DAY_MS) : null;
  if (c.status && c.status !== 'UPDATED') return BY_STATUS[c.status] ?? { kind: 'unknown', text: 'O banco não respondeu direito. Tente atualizar.' };
  if (consentDays != null && consentDays <= 0) return EXPIRED;
  const quiet = c.lastSyncedAt ? Math.floor((nowMs - Date.parse(c.lastSyncedAt)) / DAY_MS) : 0;
  if (quiet >= STALE_DAYS) return { kind: 'stale', text: `Não chega nada novo há ${quiet} dias. Confira a conexão no Pluggy Passport.` };
  if (consentDays != null && consentDays <= WARN_DAYS) {
    return { kind: 'expiring', text: `A autorização vence em ${consentDays} ${consentDays === 1 ? 'dia' : 'dias'}. Renove no Pluggy Passport.` };
  }
  return null;
}
