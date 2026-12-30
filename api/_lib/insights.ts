// O que o bot diz por conta própria: um resumo toda segunda e, uma vez por mês cada, o aviso
// de que o dia a dia chegou perto do teto e o de que passou.
import type { SupabaseClient } from '@supabase/supabase-js';
import { everydayAlert, loadFinance, planMessage, type BotMessage } from './plan.js';
import { isoParts } from './shared.js';

const MONDAY = 1;
const weekday = (iso: string): number => new Date(`${iso}T12:00:00Z`).getUTCDay();

/**
 * As mensagens de hoje, já registradas em notification_log. Registra antes de mandar: se algo
 * falhar no meio, a pessoa fica sem um aviso em vez de receber o mesmo duas vezes.
 */
export async function insightsFor(db: SupabaseClient, walletId: string, todayISO: string): Promise<BotMessage[]> {
  const d = await loadFinance(walletId, todayISO);
  const { m, y } = isoParts(todayISO);
  const log = async (kind: string) => {
    const { error } = await db.from('notification_log')
      .insert({ wallet_id: walletId, recurrence_id: null, kind, ref_month: m + 1, ref_year: y, sent_on: todayISO });
    if (error) throw error;
  };
  const sent = async (kind: string, today: boolean): Promise<boolean> => {
    let q = db.from('notification_log').select('id').eq('wallet_id', walletId).eq('kind', kind).eq('ref_month', m + 1).eq('ref_year', y);
    if (today) q = q.eq('sent_on', todayISO);
    const { data, error } = await q.limit(1);
    if (error) throw error;
    return (data ?? []).length > 0;
  };

  const alert = everydayAlert(d);
  const newAlert = alert && !(await sent(alert.kind, false)) ? alert : null;
  if (newAlert) await log(newAlert.kind);

  if (weekday(todayISO) === MONDAY && !(await sent('digest', true))) {
    const digest = planMessage(d);
    if (digest) {
      await log('digest');
      return [digest]; // o resumo já diz quanto falta ou passou
    }
  }
  return newAlert ? [{ text: newAlert.text }] : [];
}
