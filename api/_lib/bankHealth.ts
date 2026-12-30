// Aviso no Telegram quando um banco para de mandar os lançamentos ou está perto disso.
import type { SupabaseClient } from '@supabase/supabase-js';
import { accountTitle } from './context.js';
import { BANK_NAME, bankKey, bankProblem, type FinanceData } from './core.generated.js';
import type { BotMessage } from './plan.js';
import { addDaysISO, isoParts } from './shared.js';
import { escapeHtml } from './telegram.js';

const DAY_MS = 86_400_000;
/** a senha de acesso criada no Pluggy Passport vale isto */
const SECRET_DAYS = 180;
/** antes disso, a tela de Ajustes já mostra; no chat seria cedo demais */
const SOON_DAYS = 15;
/** enquanto não resolver, lembra de novo depois disso */
const REPEAT_DAYS = 7;

interface Connection {
  id: string; status: string | null; consent_expires_at: string | null; last_synced_at: string | null; created_by: string | null; credential_id: string | null;
}

/** a chave de quem conectou fica no app; a de quem montou o app, na Vercel */
const newKey = (own: boolean): string =>
  `Crie outra em Acesso via API, no Pluggy Passport, e troque ${own ? 'no app, em Ajustes, Bancos conectados' : 'nas variáveis do projeto na Vercel'}.`;

/**
 * O que está errado hoje, numa mensagem só, já registrado em notification_log. `refused` são as
 * conexões em que a Pluggy recusou o acesso na leitura de agora: isso não fica no status.
 */
export async function bankWarning(
  db: SupabaseClient, walletId: string, d: FinanceData, refused: ReadonlySet<string>, now = new Date(),
): Promise<BotMessage | null> {
  const nowMs = now.getTime();
  const [conns, links, creds] = await Promise.all([
    db.from('bank_connections').select('id, status, consent_expires_at, last_synced_at, created_by, credential_id').eq('wallet_id', walletId),
    db.from('bank_accounts').select('connection_id, account_id, name').eq('wallet_id', walletId),
    db.from('pluggy_credentials').select('id, updated_at'),
  ]);
  for (const r of [conns, links, creds]) if (r.error) throw r.error;

  const nameOf = (c: Connection): string => {
    const own = (links.data ?? []).filter((l) => l.connection_id === c.id);
    const accounts = own.flatMap((l) => d.accounts.find((a) => a.id === l.account_id) ?? []);
    const main = accounts.find((a) => a.kind !== 'card' && bankKey(a) !== 'outro');
    if (main) return accountTitle(d, main);
    const card = accounts.find((a) => bankKey(a) !== 'outro');
    return card ? BANK_NAME[bankKey(card)] : String(own[0]?.name ?? 'Banco');
  };

  const found: { key: string; line: string }[] = [];
  for (const c of (conns.data ?? []) as Connection[]) {
    const add = (kind: string, text: string) => found.push({ key: `bank:${c.id.slice(0, 8)}:${kind}`, line: `<b>${escapeHtml(nameOf(c))}</b>: ${text}` });
    const cred = (creds.data ?? []).find((x) => x.id === c.credential_id);
    const secretDays = cred ? SECRET_DAYS - Math.floor((nowMs - Date.parse(String(cred.updated_at))) / DAY_MS) : null;
    if (refused.has(c.id)) { add('refused', `A chave de acesso foi recusada. ${newKey(!!c.credential_id)}`); continue; }

    const problem = bankProblem({ status: c.status, consentExpiresAt: c.consent_expires_at, lastSyncedAt: c.last_synced_at }, nowMs);
    const consentDays = c.consent_expires_at ? (Date.parse(c.consent_expires_at) - nowMs) / DAY_MS : null;
    const early = problem?.kind === 'reading' || (problem?.kind === 'expiring' && consentDays! > SOON_DAYS);
    if (problem && !early) add(problem.kind, problem.text);
    if (secretDays != null && secretDays <= SOON_DAYS) {
      add('secret', `A chave de acesso ${secretDays > 0 ? `vence em ${secretDays} ${secretDays === 1 ? 'dia' : 'dias'}` : 'já deve ter vencido'}. ${newKey(true)}`);
    }
  }
  if (found.length === 0) return null;

  const recent = await db.from('notification_log').select('kind').eq('wallet_id', walletId)
    .in('kind', found.map((f) => f.key)).gte('sent_on', addDaysISO(d.today, 1 - REPEAT_DAYS));
  if (recent.error) throw recent.error;
  const said = new Set((recent.data ?? []).map((r) => r.kind));
  const news = found.filter((f) => !said.has(f.key));
  if (news.length === 0) return null;

  // registra antes de mandar: melhor faltar um aviso do que repetir todo dia
  const { y, m } = isoParts(d.today);
  const { error } = await db.from('notification_log').insert(news.map((f) => ({
    wallet_id: walletId, recurrence_id: null, kind: f.key, ref_month: m + 1, ref_year: y, sent_on: d.today,
  })));
  if (error) throw error;
  return { text: `<b>Atenção com ${news.length === 1 ? 'um banco' : 'os bancos'}</b>\n${news.map((f) => f.line).join('\n')}\n\nSem isso em dia, os lançamentos novos não chegam e os valores do app ficam para trás.` };
}
