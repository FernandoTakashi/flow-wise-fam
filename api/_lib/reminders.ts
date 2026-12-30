// Rotina diária: monta o lembrete das contas fixas de saída em aberto e, depois dele, o
// resumo da semana e os avisos do orçamento (insights.ts).
// NÃO lança nada sozinho (débito automático é só informativo). Idempotente
// via notification_log (um lembrete por conta por dia).
import { admin } from './supabaseAdmin.js';
import { escapeHtml, sendMessage, type InlineButton } from './telegram.js';
import { bankWarning } from './bankHealth.js';
import { insightsFor } from './insights.js';
import { loadFinance, type BotMessage } from './plan.js';
import { loadWalletBundle, occurrenceTx, type RecurrenceRow } from './finance.js';
import { dayOfMonthISO, isoParts, recurrenceDueISO, formatBRL } from './shared.js';

export interface RunSummary {
  walletsChecked: number;
  messagesSent: number;
  lembretes: number;
  avisos: number;
  erros: string[];
}

async function loggedToday(recId: string, m: number, y: number, todayISO: string): Promise<boolean> {
  const { data } = await admin().from('notification_log').select('id')
    .eq('recurrence_id', recId).eq('kind', 'due').eq('ref_month', m).eq('ref_year', y)
    .eq('sent_on', todayISO).limit(1).maybeSingle();
  return !!data;
}
async function writeLog(walletId: string, recId: string, m: number, y: number, todayISO: string): Promise<void> {
  await admin().from('notification_log')
    .insert({ wallet_id: walletId, recurrence_id: recId, kind: 'due', ref_month: m, ref_year: y, sent_on: todayISO })
    .then(() => undefined, () => undefined);
}

function inWindow(r: RecurrenceRow, mStart: string, mEnd: string, m: number, y: number): boolean {
  if (!r.active || r.start_date > mEnd || (r.end_date && r.end_date < mStart)) return false;
  // empréstimo/parcelamento: nº da parcela deste mês tem que estar entre 1 e o total
  if (r.installments_total) {
    const [sy, sm] = r.start_date.split('-').map(Number);
    const no = (r.installments_done ?? 0) + (y - sy) * 12 + (m - (sm - 1)) + 1;
    if (no < 1 || no > r.installments_total) return false;
  }
  return true;
}

/** `refused`: conexões de banco em que a Pluggy recusou o acesso na leitura de hoje. */
export async function runReminders(todayISO: string, refused: ReadonlySet<string> = new Set()): Promise<RunSummary> {
  const db = admin();
  const summary: RunSummary = { walletsChecked: 0, messagesSent: 0, lembretes: 0, avisos: 0, erros: [] };

  const { data: links, error } = await db.from('chat_links').select('provider, external_id, wallet_id');
  if (error) throw error;
  if (!links || links.length === 0) return summary;

  const byWallet = new Map<string, { provider: string; external_id: string }[]>();
  for (const l of links) {
    const arr = byWallet.get(l.wallet_id) ?? [];
    arr.push({ provider: l.provider, external_id: l.external_id });
    byWallet.set(l.wallet_id, arr);
  }

  const { m, y } = isoParts(todayISO);        // m: 0-11
  const refMonth = m + 1;
  const mStart = dayOfMonthISO(y, m, 1);
  const mEnd = dayOfMonthISO(y, m + 1, 0);

  for (const [walletId, chats] of byWallet) {
    summary.walletsChecked += 1;
    const send = async (message: BotMessage) => {
      for (const c of chats) {
        if (c.provider !== 'telegram') continue;
        try {
          await sendMessage(c.external_id, message.text, message.buttons?.length ? message.buttons : undefined);
          summary.messagesSent += 1;
        } catch (e) {
          summary.erros.push(`send ${c.external_id}: ${(e as Error).message}`);
        }
      }
    };
    try {
      const bundle = await loadWalletBundle(walletId);
      const expenses = bundle.recurrences.filter((r) => r.kind === 'expense' && inWindow(r, mStart, mEnd, m, y));

      const cardIds = new Set(bundle.accounts.filter((a) => a.kind === 'card').map((a) => a.id));
      const due: { rec: RecurrenceRow; amount: number }[] = [];

      for (const rec of expenses) {
        const dueISO = recurrenceDueISO(y, m, rec.day);
        if (dueISO > todayISO) continue;                       // ainda não venceu
        // gasto lançado antes do banco: avisa só no dia, e no cartão não há o que pagar
        if (rec.end_date && rec.end_date === rec.start_date && !rec.installments_total && (dueISO !== todayISO || cardIds.has(rec.account_id ?? ''))) continue;
        const occ = await occurrenceTx(rec.id, m, y);
        if (occ && occ.status === 'cleared') continue;         // já pago
        if (await loggedToday(rec.id, refMonth, y, todayISO)) continue;

        due.push({ rec, amount: occ?.amount_cents ?? rec.amount_cents });
        await writeLog(walletId, rec.id, refMonth, y, todayISO);
        summary.lembretes += 1;
      }

      if (due.length > 0) {
        const lines = ['🔔 <b>Contas a pagar</b>'];
        const buttons: InlineButton[][] = [];
        for (const d of due) {
          const atraso = recurrenceDueISO(y, m, d.rec.day) < todayISO ? ' (em atraso)' : '';
          const diaTxt = d.rec.day <= 0 ? 'no último dia' : `dia ${d.rec.day}`;
          const auto = d.rec.autopay ? ' · débito automático' : '';
          lines.push(`• ${escapeHtml(d.rec.description)} — <b>${formatBRL(d.amount)}</b> · vence ${diaTxt}${auto}${atraso}`);
          if (buttons.length < 8) {
            buttons.push([{ text: `✅ Paguei: ${d.rec.description}`.slice(0, 60), callback_data: `pay:${d.rec.id}:${refMonth}:${y}` }]);
          }
        }
        await send({ text: lines.join('\n'), buttons });
      }
    } catch (e) {
      summary.erros.push(`wallet ${walletId}: ${(e as Error).message}`);
    }

    // à parte: uma falha aqui não pode levar junto o lembrete das contas
    try {
      const warning = await bankWarning(db, walletId, await loadFinance(walletId, todayISO), refused);
      if (warning) { await send(warning); summary.avisos += 1; }
    } catch (e) {
      summary.erros.push(`bancos ${walletId}: ${(e as Error).message}`);
    }

    try {
      for (const message of await insightsFor(db, walletId, todayISO)) {
        await send(message);
        summary.avisos += 1;
      }
    } catch (e) {
      summary.erros.push(`avisos ${walletId}: ${(e as Error).message}`);
    }
  }

  return summary;
}
