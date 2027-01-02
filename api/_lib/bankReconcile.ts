// Open Finance — conciliação depois da importação:
//  1) fixos: liga sozinho o lançamento do banco à ocorrência do mês, pelo valor,
//     pelo nome ou pela regra aprendida (recurrences.match_text);
//  2) faturas: o pagamento importado no cartão marca a fatura como paga.
import type { SupabaseClient } from '@supabase/supabase-js';
import { allTheirs } from './core.generated.js';
import { addDaysISO, recurrenceDueISO } from './shared.js';
import { selectAll } from './selectAll.js';
import { normalizeDesc } from './text.js';
import { matchRecurrences } from './recurrenceMatch.js';

export { normalizeDesc };

// começo de descrição que não diz de quem é ("Pagamento de boleto…", "Pix enviado…")
const LEADING_GENERIC = new Set(('PIX TRANSFERENCIA ENVIADO ENVIADA RECEBIDO RECEBIDA PELO PELA PAGAMENTO EFETUADO PARCELA PAGA '
  + 'DE DO DA QR CODE BOLETO COMPRA DEBITO CREDITO AUTOMATICO CONTA CONTAS').split(' '));

/** Regra a partir da descrição do banco: de quem é, sem o começo genérico (até ~24 letras) — estável mês a mês. */
export function matchTextFrom(desc: string): string | null {
  const words = normalizeDesc(desc).split(' ');
  while (words.length && LEADING_GENERIC.has(words[0])) words.shift();
  let rule = '';
  for (const w of words) {
    if (rule.length >= 24) break;
    rule = rule ? `${rule} ${w}` : w;
  }
  return rule.length >= 4 ? rule : null;
}

interface RecRow {
  id: string; kind: string; description: string; account_id: string | null; category_id: string | null; day: number;
  start_date: string; end_date: string | null; amount_cents: number; shared: boolean; match_text: string | null;
  installments_total: number | null; installments_done: number | null;
}
interface TxRow {
  id: string; account_id: string; kind: string; date: string; description: string; amount_cents: number;
  installment_no: number | null; installment_of: number | null; category_user_at: string | null;
  other_person_id?: string | null; other_cents?: number | null; accounts?: { kind: string; other_person_id?: string | null } | null;
}

/** Compra que é toda de outra pessoa não paga conta fixa nossa. */
const isTheirs = (t: TxRow): boolean => allTheirs([{ id: t.account_id, otherPersonId: t.accounts?.other_person_id }])({
  accountId: t.account_id, kind: t.kind, amountCents: Number(t.amount_cents),
  otherPersonId: t.other_person_id, otherCents: t.other_cents == null ? null : Number(t.other_cents),
});

const SCHEDULED_DAYS = 35;

/** Ocorrências do fixo (mês/ano e vencimento) entre dois meses, respeitando vigência e nº de parcelas. */
export function occurrencesBetween(
  r: Pick<RecRow, 'day' | 'start_date' | 'end_date' | 'installments_total' | 'installments_done'>, fromISO: string, toISO: string,
): { month: number; year: number; dueISO: string }[] {
  const [sy, sm] = fromISO.split('-').map(Number);
  const [ty, tm] = toISO.split('-').map(Number);
  const [ry, rm] = r.start_date.split('-').map(Number);
  const out: { month: number; year: number; dueISO: string }[] = [];
  for (let y = sy, m = sm; y < ty || (y === ty && m <= tm); m === 12 ? (y += 1, m = 1) : (m += 1)) {
    const dueISO = recurrenceDueISO(y, m - 1, r.day);
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key < r.start_date.slice(0, 7) || (r.end_date && key > r.end_date.slice(0, 7))) continue;
    if (r.installments_total) {
      const no = (r.installments_done ?? 0) + (y - ry) * 12 + (m - rm) + 1;
      if (no < 1 || no > r.installments_total) continue;
    }
    out.push({ month: m, year: y, dueISO });
  }
  return out;
}

/**
 * Liga lançamentos importados aos fixos, nos meses desde o corte até o mês
 * corrente (sinais em recurrenceMatch). Só entra fixo de conta ligada ao banco
 * (ou sem conta); o pagamento pode ter saído de outra conta ligada. O que o
 * usuário desligou na mão não é ligado de novo.
 */
export async function autoLinkRecurrences(db: SupabaseClient, walletId: string, todayISO: string): Promise<number> {
  const [recs, cut] = await Promise.all([
    db.from('recurrences').select('id, kind, description, account_id, category_id, day, start_date, end_date, amount_cents, shared, match_text, installments_total, installments_done')
      .eq('wallet_id', walletId).eq('active', true),
    db.from('bank_accounts').select('account_id, import_from')
      .eq('wallet_id', walletId).not('account_id', 'is', null).not('import_from', 'is', null),
  ]);
  if (recs.error) throw recs.error;
  if (cut.error) throw cut.error;
  const linkedAccounts = new Set((cut.data ?? []).map((c) => c.account_id as string));
  const rows = ((recs.data ?? []) as RecRow[]).filter((r) => !r.account_id || linkedAccounts.has(r.account_id));
  if (linkedAccounts.size === 0 || rows.length === 0) return 0;

  const earliest = (cut.data ?? []).map((c) => c.import_from as string).sort()[0];
  // débito que o banco já agendou na conta também é o fixo (a parcela futura do cartão, não)
  const untilISO = addDaysISO(todayISO, SCHEDULED_DAYS);
  const [found, linked] = await Promise.all([
    selectAll<TxRow>((from, to) => db.from('transactions')
      .select('id, account_id, kind, date, description, amount_cents, installment_no, installment_of, category_user_at, other_person_id, other_cents, accounts(kind, other_person_id)')
      .eq('wallet_id', walletId).eq('source', 'import').is('recurrence_id', null).is('recurrence_unlinked_at', null)
      .gte('date', earliest).lte('date', untilISO).order('id').range(from, to)),
    selectAll<{ recurrence_id: string; occ_month: number; occ_year: number }>((from, to) => db.from('transactions')
      .select('recurrence_id, occ_month, occ_year')
      .eq('wallet_id', walletId).not('recurrence_id', 'is', null).gte('date', addDaysISO(earliest, -40)).order('id').range(from, to)),
  ]);
  const free = found.filter((t) => (t.date <= todayISO || t.accounts?.kind !== 'card') && !isTheirs(t));
  const done = new Set(linked.map((l) => `${l.recurrence_id}:${l.occ_year}-${l.occ_month}`));

  const occurrences = rows.flatMap((r) => occurrencesBetween(r, earliest, untilISO)
    .filter((o) => !done.has(`${r.id}:${o.year}-${o.month}`))
    .map((o) => ({
      ...o, recurrenceId: r.id, kind: r.kind, description: r.description, amountCents: Number(r.amount_cents),
      accountId: r.account_id, matchText: r.match_text, installments: !!r.installments_total,
      once: !!r.end_date && r.end_date === r.start_date && !r.installments_total,
    })));
  const pairs = matchRecurrences(occurrences, free.map((t) => ({
    id: t.id, accountId: t.account_id, kind: t.kind, date: t.date, description: t.description,
    amountCents: Number(t.amount_cents), installmentOf: t.installment_of, installmentNo: t.installment_no,
  })));

  const recById = new Map(rows.map((r) => [r.id, r]));
  const txById = new Map(free.map((t) => [t.id, t]));
  for (const p of pairs) {
    const r = recById.get(p.occurrence.recurrenceId)!;
    const upd = await db.from('transactions').update({
      recurrence_id: r.id, occ_month: p.occurrence.month, occ_year: p.occurrence.year,
      ...(r.kind === 'expense' && r.shared ? { shared: true } : {}),
      // a categoria do fixo vale mais que a automática, nunca mais que a escolhida
      ...(txById.get(p.tx.id)!.category_user_at || !r.category_id ? {} : { category_id: r.category_id }),
    }).eq('id', p.tx.id);
    if (upd.error) throw upd.error;
    // valor idêntico: guarda de quem é, pra reconhecer também quando o valor mudar (reajuste)
    const rule = p.exact && !p.occurrence.once && !r.match_text ? matchTextFrom(p.tx.description) : null;
    if (rule) {
      const learn = await db.from('recurrences').update({ match_text: rule }).eq('id', r.id);
      if (learn.error) throw learn.error;
      r.match_text = rule;
    }
  }
  return pairs.length;
}

/**
 * Pagamento importado no cartão (transferência que credita o cartão) quita a
 * fatura em aberto cujo período cobre a data do pagamento: fechada antes dele
 * e vencendo até 10 dias depois. Marca paga e liga o pagamento à fatura.
 * Só pra cartão sem fatura publicada pelo banco (`billed` = os que têm, ver bankBills).
 */
export async function markPaidInvoices(db: SupabaseClient, walletId: string, billed: Set<string> = new Set()): Promise<number> {
  const cards = await db.from('bank_accounts').select('account_id')
    .eq('wallet_id', walletId).eq('type', 'CREDIT').not('account_id', 'is', null).not('import_from', 'is', null);
  if (cards.error) throw cards.error;
  let count = 0;
  for (const c of cards.data ?? []) {
    const cardId = c.account_id as string;
    if (billed.has(cardId)) continue;
    const [pays, invs] = await Promise.all([
      db.from('transactions').select('id, date')
        .eq('account_id', cardId).eq('source', 'import').eq('kind', 'transfer').eq('transfer_credit', true)
        .is('card_invoice_id', null).eq('status', 'cleared').order('date'),
      db.from('card_invoices').select('id, closing_date, due_date, status')
        .eq('account_id', cardId).eq('status', 'open').order('closing_date'),
    ]);
    if (pays.error) throw pays.error;
    if (invs.error) throw invs.error;
    const open = [...(invs.data ?? [])];
    for (const p of pays.data ?? []) {
      // a fatura mais recente já fechada na data do pagamento
      const inv = open
        .filter((i) => (i.closing_date as string) <= p.date && p.date <= addDaysISO(i.due_date as string, 10))
        .sort((a, b) => ((a.closing_date as string) < (b.closing_date as string) ? 1 : -1))[0];
      if (!inv) continue;
      const a = await db.from('transactions').update({ card_invoice_id: inv.id }).eq('id', p.id);
      if (a.error) throw a.error;
      const b = await db.from('card_invoices').update({ status: 'paid', paid_transaction_id: p.id }).eq('id', inv.id);
      if (b.error) throw b.error;
      open.splice(open.indexOf(inv), 1);
      count += 1;
    }
  }
  return count;
}
