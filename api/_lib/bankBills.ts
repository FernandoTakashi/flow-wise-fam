// Faturas de cartão pelo Open Finance: o banco publica a fatura quando ela fecha
// (fechamento, vencimento, total e pagamentos). A que ainda está aberta não vem na
// lista — o app estima as datas dela e soma o que já foi pago adiantado.
import type { SupabaseClient } from '@supabase/supabase-js';
import { listBills, type PluggyBill, type PluggyCreds } from './pluggy.js';
import { dayOfMonthISO, invoiceRefFromDueMonth } from './shared.js';

export interface InvoiceRowDb {
  id: string; ref_month: number; ref_year: number; closing_date: string; due_date: string;
  status: string; bank_bill_id: string | null; bank_total_cents: number | null; bank_paid_cents: number | null;
}
export type InvoicePatch = Omit<InvoiceRowDb, 'ref_month' | 'ref_year'>;

interface Input {
  bills: PluggyBill[];
  invoices: InvoiceRowDb[];
  /** pagamentos que chegaram no cartão */
  payments: { date: string; cents: number }[];
  /** compras menos estornos de cada fatura */
  spentByInvoice: Map<string, number>;
  card: { closing_day: number | null; due_day: number | null };
  todayISO: string;
}

/** diferença que ainda conta como quitada (arredondamento do banco) */
const TOLERANCE_CENTS = 5;
const cents = (v: number | null | undefined): number => Math.round((v ?? 0) * 100);
const sum = (l: { cents: number }[]): number => l.reduce((s, p) => s + p.cents, 0);
const addDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const order = (r: { ref_year: number; ref_month: number }): number => r.ref_year * 12 + r.ref_month;

/** Dias entre fechar e vencer: o mais comum nas faturas do banco (feriado e fim de semana desviam). */
export function usualGapDays(bills: { closing: string; due: string }[]): number | null {
  const count = new Map<number, number>();
  for (const b of bills) {
    const gap = Math.round((Date.parse(b.due) - Date.parse(b.closing)) / 86_400_000);
    count.set(gap, (count.get(gap) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? null;
}

/** Pura: como cada fatura do app deve ficar, dado o que o banco diz. Só devolve o que muda. */
export function planInvoices({ bills, invoices, payments, spentByInvoice, card, todayISO }: Input): InvoicePatch[] {
  const closingDay = card.closing_day ?? 1;
  const dueDay = card.due_day ?? closingDay;
  const mapped = bills
    .filter((b) => b.dueDate && b.billClosingDate)
    .map((b) => {
      const due = b.dueDate.slice(0, 10);
      const ref = invoiceRefFromDueMonth(Number(due.slice(5, 7)), Number(due.slice(0, 4)), closingDay, dueDay);
      return {
        id: b.id, due, closing: b.billClosingDate!.slice(0, 10), ref_month: ref.refMonth, ref_year: ref.refYear,
        total: cents(b.totalAmount),
        paid: (b.payments ?? []).map((p) => ({ date: (p.paymentDate ?? '').slice(0, 10), cents: cents(p.amount) })),
      };
    })
    .sort((a, b) => order(a) - order(b));
  const last = mapped[mapped.length - 1];
  if (!last) return [];

  // pagamentos depois do último fechamento que o banco ainda não listou em fatura nenhuma
  const since = (l: { date: string; cents: number }[]) => sum(l.filter((p) => p.date >= last.closing));
  const notListedYet = Math.max(0, since(payments) - since(mapped.flatMap((b) => b.paid)));

  // O que sobra de uma fatura é adiantamento da próxima. O Nubank lista o adiantamento na
  // fatura anterior e publica a seguinte já descontada (até zerada): aqui o total volta a ser
  // o das compras, sem nunca passar da soma delas.
  let ahead = 0;
  const settled = new Map<number, { total: number; paid: number }>();
  for (const bill of mapped) {
    const inv = invoices.find((i) => order(i) === order(bill));
    const spent = (inv && spentByInvoice.get(inv.id)) ?? 0;
    const total = Math.max(bill.total, Math.min(bill.total + ahead, spent));
    const available = ahead + sum(bill.paid) + (bill === last ? notListedYet : 0);
    const paid = Math.max(0, Math.min(available, total));
    ahead = Math.max(0, available - paid);
    settled.set(order(bill), { total, paid });
  }

  const gap = usualGapDays(mapped)!;
  const next: InvoicePatch[] = [];
  for (const inv of [...invoices].sort((a, b) => order(a) - order(b))) {
    const bill = mapped.find((b) => order(b) === order(inv));
    if (bill) {
      const { total, paid } = settled.get(order(bill))!;
      next.push({
        id: inv.id, closing_date: bill.closing, due_date: bill.due, bank_bill_id: bill.id,
        bank_total_cents: total, bank_paid_cents: paid,
        status: paid >= total - TOLERANCE_CENTS ? 'paid' : 'closed',
      });
    } else if (order(inv) > order(last)) {
      const dueOffset = dueDay > closingDay ? 0 : 1;
      const due = dayOfMonthISO(inv.ref_year, inv.ref_month - 1 + dueOffset, dueDay);
      const closing = addDays(due, -gap);
      const spent = Math.max(0, spentByInvoice.get(inv.id) ?? 0);
      const paid = Math.min(ahead, spent);
      ahead -= paid;
      const closed = todayISO > closing;
      next.push({
        id: inv.id, closing_date: closing, due_date: due, bank_bill_id: null, bank_total_cents: null, bank_paid_cents: paid,
        status: !closed ? 'open' : spent > 0 && paid >= spent - TOLERANCE_CENTS ? 'paid' : 'closed',
      });
    }
  }
  const byId = new Map(invoices.map((i) => [i.id, i as unknown as Record<string, unknown>]));
  return next.filter((n) => Object.entries(n).some(([k, v]) => String(v ?? '') !== String(byId.get(n.id)![k] ?? '')));
}

/** Atualiza as faturas de um cartão ligado. `false` = o banco não manda fatura pra este cartão. */
export async function syncBills(
  db: SupabaseClient, creds: PluggyCreds, externalAccountId: string,
  card: { id: string; closing_day: number | null; due_day: number | null }, todayISO: string,
): Promise<boolean> {
  const [bills, invs, txs] = await Promise.all([
    listBills(creds, externalAccountId),
    db.from('card_invoices')
      .select('id, ref_month, ref_year, closing_date, due_date, status, bank_bill_id, bank_total_cents, bank_paid_cents')
      .eq('account_id', card.id),
    db.from('transactions').select('kind, amount_cents, date, transfer_credit, card_invoice_id')
      .eq('account_id', card.id).eq('source', 'import'),
  ]);
  if (invs.error) throw invs.error;
  if (txs.error) throw txs.error;
  if (!bills.some((b) => b.dueDate && b.billClosingDate)) return false;

  const spentByInvoice = new Map<string, number>();
  const payments: Input['payments'] = [];
  for (const t of txs.data ?? []) {
    const v = Number(t.amount_cents);
    if (t.kind === 'transfer') { if (t.transfer_credit) payments.push({ date: t.date as string, cents: v }); continue; }
    if (!t.card_invoice_id) continue;
    const id = t.card_invoice_id as string;
    spentByInvoice.set(id, (spentByInvoice.get(id) ?? 0) + (t.kind === 'expense' ? v : -v));
  }
  const patches = planInvoices({
    bills, invoices: (invs.data ?? []) as InvoiceRowDb[], payments, spentByInvoice, card, todayISO,
  });
  for (const { id, ...fields } of patches) {
    // "paga" que na verdade estava aberta: solta o pagamento que tinha sido ligado a ela
    const upd = await db.from('card_invoices')
      .update(fields.status === 'paid' ? fields : { ...fields, paid_transaction_id: null }).eq('id', id);
    if (upd.error) throw upd.error;
  }
  return true;
}
