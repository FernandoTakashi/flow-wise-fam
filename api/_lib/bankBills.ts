// Faturas de cartão pelo Open Finance: o banco publica a fatura quando ela fecha
// (fechamento, vencimento, total e pagamentos). A que ainda está aberta não vem na
// lista — o app estima as datas dela e soma o que já foi pago adiantado.
import type { SupabaseClient } from '@supabase/supabase-js';
import { listBills, type PluggyBill, type PluggyCreds } from './pluggy.js';
import { selectAll } from './selectAll.js';
import { invoiceDates, invoiceRefFromDueMonth } from './shared.js';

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
  /** estornos e descontos que chegaram no cartão */
  credits?: { date: string; cents: number }[];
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
export function planInvoices({ bills, invoices, payments, credits = [], spentByInvoice, card, todayISO }: Input): InvoicePatch[] {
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

  // O que sobra de uma fatura é adiantamento da próxima. O Nubank lista o adiantamento na
  // fatura anterior e publica a seguinte já descontada (até zerada): aqui o total volta a ser
  // o das compras, sem nunca passar da soma delas.
  // Sobra só conta com pagamento que entrou no extrato: a lista da fatura às vezes repete
  // o mesmo pagamento (visto no Itaú) e viraria um adiantamento que não existe.
  const firstImported = payments.reduce((min, p) => (p.date < min ? p.date : min), '9999-12-31');
  let ahead = 0;
  const settled = new Map<number, { total: number; paid: number }>();
  mapped.forEach((bill, k) => {
    const inv = invoices.find((i) => order(i) === order(bill));
    const spent = (inv && spentByInvoice.get(inv.id)) ?? 0;
    const total = Math.max(0, bill.total, Math.min(bill.total + ahead, spent));
    const listed = [...new Map(bill.paid.map((p) => [`${p.date} ${p.cents}`, p])).values()];
    const nextClosing = mapped[k + 1]?.closing ?? '9999-12-31';
    const received = sum(payments.filter((p) => p.date >= bill.closing && p.date < nextClosing));
    // pago antes de o app começar a importar: só a lista do banco sabe
    const beforeImport = sum(listed.filter((p) => p.date >= bill.closing && p.date < firstImported));
    const available = ahead + received + (payments.length ? beforeImport : 0);
    const covered = Math.min(available, total);
    ahead = received > 0 || ahead > 0 ? available - covered : 0;
    const paid = Math.max(covered, Math.min(sum(listed), total));
    // "Desconto em Fatura" do Itaú: o cliente paga a menos e o banco abate o resto depois de fechar
    const discounted = credits.some((c) => c.date > bill.closing && c.date <= addDays(bill.due, 5)
      && Math.abs(total - paid - c.cents) <= TOLERANCE_CENTS);
    settled.set(order(bill), { total, paid: discounted ? total : paid });
  });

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
      const due = invoiceDates(inv.ref_month, inv.ref_year, closingDay, dueDay).dueDate;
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
    selectAll<{ kind: string; amount_cents: number; date: string; transfer_credit: boolean; card_invoice_id: string | null }>(
      (from, to) => db.from('transactions').select('kind, amount_cents, date, transfer_credit, card_invoice_id')
        .eq('account_id', card.id).eq('source', 'import').order('id').range(from, to)),
  ]);
  if (invs.error) throw invs.error;
  if (!bills.some((b) => b.dueDate && b.billClosingDate)) return false;

  const spentByInvoice = new Map<string, number>();
  const payments: Input['payments'] = [];
  const credits: Input['payments'] = [];
  for (const t of txs) {
    const v = Number(t.amount_cents);
    if (t.kind === 'transfer') { if (t.transfer_credit) payments.push({ date: t.date as string, cents: v }); continue; }
    if (t.kind === 'income') credits.push({ date: t.date, cents: v });
    if (!t.card_invoice_id) continue;
    const id = t.card_invoice_id as string;
    spentByInvoice.set(id, (spentByInvoice.get(id) ?? 0) + (t.kind === 'expense' ? v : -v));
  }
  const patches = planInvoices({
    bills, invoices: (invs.data ?? []) as InvoiceRowDb[], payments, credits, spentByInvoice, card, todayISO,
  });
  for (const { id, ...fields } of patches) {
    // "paga" que na verdade estava aberta: solta o pagamento que tinha sido ligado a ela
    const upd = await db.from('card_invoices')
      .update(fields.status === 'paid' ? fields : { ...fields, paid_transaction_id: null }).eq('id', id);
    if (upd.error) throw upd.error;
  }
  return true;
}
