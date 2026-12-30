// Open Finance (Pluggy) — importação de lançamentos.
// Nas contas ligadas (bank_accounts.account_id) com data de corte
// (import_from), o banco é a fonte da verdade: cada sincronização reconcilia
// a janela [import_from, ∞) inteira — cria o que chegou, atualiza o que mudou
// (valor, data, pendente→postado) e apaga o que o banco não manda mais.
// Categoria é automática até o usuário escolher outra (ver bankCategories).
// Campos de classificação (categoria escolhida, responsável, conjunto, grupo 50/30/20,
// fixo, nota) são do usuário e nunca são sobrescritos.
import type { SupabaseClient } from '@supabase/supabase-js';
import { loanDeposits } from './bankLoans.js';
import { listBills, listTransactions, type PluggyCreds, type PluggyTransaction } from './pluggy.js';
import { credsForConnection } from './pluggyCreds.js';
import { syncBills } from './bankBills.js';
import { invoiceDates, invoiceRefFromDueMonth, isoParts, resolveInvoiceRef, spDateISO } from './shared.js';
import { autoLinkRecurrences, markPaidInvoices } from './bankReconcile.js';
import { pairPassThrough, pairOwnTransfers } from './ownTransfers.js';
import {
  isInvestMove, isOwnMoneyMove, learnCategories, nextCategory, type CategoryRef, type LearnedCategories, type UserChoice,
} from './bankCategories.js';
import { selectAll } from './selectAll.js';

const SOURCE = 'pluggy';
const MATCH_WINDOW_DAYS = 3;
// depois da primeira leitura completa, só este período é relido: basta pra pegar o que
// o banco corrige, é rápido e não depende de a Pluggy guardar o histórico pra sempre
const RESYNC_DAYS = 120;
// folga na leitura pra achar o par de uma transferência feita na virada do período
const PAIR_MARGIN_DAYS = 4;

const addDaysISO = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

// "Pagamento de fatura" na conta corrente / pagamento recebido no cartão:
// é transferência (quita a fatura), não despesa nem receita.
const BANK_BILL_PAYMENT = /pagamento\s+(de\s+)?fatura|pagto\.?\s*fatura|pag\.?\s*fatura|fatura\s+cart/i;
const CARD_PAYMENT = /pagamento|pagto|pgto/i;

interface CardAccount { id: string; kind: string; closing_day: number | null; due_day: number | null }

export interface ImportTarget {
  walletId: string;
  /** conta do app */
  account: CardAccount;
  /** conta na Pluggy */
  externalAccountId: string;
  importFrom: string;
  /** relê desde aqui (nunca antes de importFrom) */
  syncFrom: string;
  /** quem conectou o banco — vira responsável/autor dos lançamentos importados */
  ownerId: string | null;
  /** credencial da Pluggy da conexão dessa conta */
  creds: PluggyCreds;
  /** categorias ativas da carteira e regras aprendidas com as escolhas do usuário */
  categories: CategoryRef[];
  learned: LearnedCategories;
}

export interface ImportResult {
  created: number; updated: number; deleted: number; errors: string[];
  /** só no importWallet: fixos ligados pela regra aprendida e faturas marcadas como pagas */
  fixosLinked?: number; invoicesPaid?: number;
}

/** Linha de transação do app derivada de um lançamento da Pluggy (sem os campos de classificação). */
export interface MappedTx {
  external_id: string;
  kind: 'income' | 'expense' | 'transfer';
  amount_cents: number;
  date: string;
  status: 'pending' | 'cleared';
  description: string;
  transfer_credit: boolean;
  /** aplicação/resgate: conta como guardado no mês */
  invest_move: boolean;
  ref_month: number;
  ref_year: number;
  installment_no: number | null;
  installment_of: number | null;
  /** só cartão (despesa/estorno): competência da fatura */
  invoiceRef: { refMonth: number; refYear: number } | null;
  /** categoria da Pluggy (código) — vira categoria da carteira em `nextCategory` */
  pluggyCategoryId: string | null;
}

/** Pura — testável sem rede nem banco. */
export function mapPluggyTx(
  p: PluggyTransaction, account: Pick<CardAccount, 'kind' | 'closing_day' | 'due_day'>, todayISO = spDateISO(new Date()),
  /** vencimento (yyyy-mm-dd) de cada fatura publicada, pelo id */
  billDue: Map<string, string> = new Map(),
): MappedTx {
  const isCard = account.kind === 'card';
  const date = spDateISO(new Date(p.date));
  const cents = Math.round(Math.abs(p.amount) * 100);
  const desc = (p.description || p.descriptionRaw || '').trim();
  const cc = p.creditCardMetadata ?? null;

  let kind: MappedTx['kind'];
  let transferCredit = false;
  if (isCard) {
    if (p.amount >= 0) kind = 'expense';                                   // compra
    else if (CARD_PAYMENT.test(desc) || p.operationType === 'PAGAMENTO_FATURA') { kind = 'transfer'; transferCredit = true; }
    else kind = 'income';                                                  // estorno/crédito
  } else if (isOwnMoneyMove(p.categoryId)) {
    kind = 'transfer'; transferCredit = p.amount >= 0;                     // entre contas próprias, aplicação/resgate
  } else if (p.amount < 0) {
    kind = BANK_BILL_PAYMENT.test(desc) ? 'transfer' : 'expense';
  } else {
    kind = 'income';
  }

  let invoiceRef: MappedTx['invoiceRef'] = null;
  if (isCard && kind !== 'transfer') {
    const m = /^(\d{4})-(\d{2})/.exec(cc?.billForecastDate ?? billDue.get(cc?.billId ?? '') ?? '');
    const closing = account.closing_day ?? 1;
    const due = account.due_day ?? closing;
    invoiceRef = m
      ? invoiceRefFromDueMonth(Number(m[2]), Number(m[1]), closing, due)
      : resolveInvoiceRef(date, closing, due);
  }
  const { y, m } = isoParts(date);
  const ref = invoiceRef ?? { refMonth: m + 1, refYear: y };
  const totalInst = cc?.totalInstallments && cc.totalInstallments > 1 ? cc.totalInstallments : null;

  return {
    external_id: p.id,
    kind,
    amount_cents: cents,
    date,
    // cartão: "PENDING" na Pluggy inclui compra já feita em fatura aberta — pra você
    // é lançamento de verdade. Só a parcela com data futura fica "prevista".
    status: isCard ? (date > todayISO ? 'pending' : 'cleared') : (p.status === 'PENDING' ? 'pending' : 'cleared'),
    description: desc,
    transfer_credit: transferCredit,
    invest_move: !isCard && isInvestMove(p.categoryId, desc),
    ref_month: ref.refMonth,
    ref_year: ref.refYear,
    installment_no: totalInst ? (cc?.installmentNumber ?? null) : null,
    installment_of: totalInst,
    invoiceRef,
    pluggyCategoryId: p.categoryId ?? null,
  };
}

const dayDiff = (a: string, b: string) =>
  Math.abs((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);

interface ExistingRow {
  id: string; external_id: string | null; kind: string; amount_cents: number; date: string; status: string;
  description: string; transfer_credit: boolean; invest_move: boolean; ref_month: number; ref_year: number;
  installment_no: number | null; installment_of: number | null; card_invoice_id: string | null;
  category_id: string | null; category_user_at: string | null; recurrence_id: string | null;
}

async function ensureInvoiceRef(
  db: SupabaseClient, walletId: string, card: CardAccount, refMonth: number, refYear: number,
  cache: Map<string, string>,
): Promise<string> {
  const key = `${refYear}-${refMonth}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const found = await db.from('card_invoices').select('id')
    .eq('account_id', card.id).eq('ref_year', refYear).eq('ref_month', refMonth).maybeSingle();
  if (found.error) throw found.error;
  let id = found.data?.id as string | undefined;
  if (!id) {
    const closing = card.closing_day ?? 1;
    const { closingDate, dueDate } = invoiceDates(refMonth, refYear, closing, card.due_day ?? closing);
    const ins = await db.from('card_invoices').insert({
      wallet_id: walletId, account_id: card.id, ref_month: refMonth, ref_year: refYear,
      closing_date: closingDate, due_date: dueDate, status: 'open',
    }).select('id').single();
    if (ins.error) throw ins.error;
    id = ins.data.id as string;
  }
  cache.set(key, id);
  return id;
}

async function fetchRemote(t: ImportTarget): Promise<MappedTx[]> {
  const margin = addDaysISO(t.syncFrom, -PAIR_MARGIN_DAYS);
  const from = margin > t.importFrom ? margin : t.importFrom;
  const listed = await listTransactions(t.creds, t.externalAccountId, from);
  // parcela de compra antiga: o Itaú só diz em qual fatura entrou pelo id dela
  const needsBills = t.account.kind === 'card' && listed.some((p) => p.creditCardMetadata?.billId && !p.creditCardMetadata.billForecastDate);
  const bills = needsBills ? await listBills(t.creds, t.externalAccountId) : [];
  const billDue = new Map(bills.filter((b) => b.dueDate).map((b) => [b.id, b.dueDate.slice(0, 10)]));
  return listed
    .map((p) => mapPluggyTx(p, t.account, undefined, billDue))
    // a Pluggy filtra por data em UTC; a regra do corte é pela data de SP
    .filter((m) => m.date >= from && m.amount_cents > 0);
}

/** O que só dá pra saber olhando todas as contas da carteira juntas. */
interface WalletContext {
  remote: MappedTx[];
  /** external_id dos dois lados de cada transferência entre contas da carteira, e do dinheiro de empréstimo */
  ownTransfers: Set<string>;
  /** algum banco não respondeu: quem já é transferência fica assim, mesmo sem achar o par */
  keepTransfers: boolean;
}

/** Reconcilia os lançamentos de uma conta ligada com o que a Pluggy manda. */
export async function importAccount(db: SupabaseClient, t: ImportTarget, ctx?: WalletContext): Promise<ImportResult> {
  const result: ImportResult = { created: 0, updated: 0, deleted: 0, errors: [] };
  const fetched = ctx?.remote ?? await fetchRemote(t);
  const remote = fetched.filter((m) => m.date >= t.syncFrom);
  // o que é mais velho que tudo o que a Pluggy mandou não sumiu do banco: ela é que não guarda mais
  const oldest = fetched.reduce<string | null>((o, m) => (o && o < m.date ? o : m.date), null);
  const remoteIds = new Set(remote.map((m) => m.external_id));

  const existing = await selectAll<ExistingRow>((from, to) => db.from('transactions')
    .select('id, external_id, kind, amount_cents, date, status, description, transfer_credit, invest_move, ref_month, ref_year, installment_no, installment_of, card_invoice_id, category_id, category_user_at, recurrence_id')
    .eq('wallet_id', t.walletId).eq('account_id', t.account.id).eq('external_source', SOURCE).gte('date', t.syncFrom).order('id').range(from, to));
  const byExt = new Map(existing.filter((r) => r.external_id).map((r) => [r.external_id!, r]));
  const seen = new Set<string>();
  // candidatos a "mesmo lançamento com id novo": importados cujo id a Pluggy não manda mais
  const orphans = existing.filter((r) => !r.external_id || !remoteIds.has(r.external_id));

  const invoiceCache = new Map<string, string>();
  const toInsert: Record<string, unknown>[] = [];

  for (const m of remote) {
    try {
      const invoiceId = m.invoiceRef
        ? await ensureInvoiceRef(db, t.walletId, t.account, m.invoiceRef.refMonth, m.invoiceRef.refYear, invoiceCache)
        : null;
      const fields: Record<string, unknown> = {
        external_id: m.external_id, kind: m.kind, amount_cents: m.amount_cents, date: m.date, status: m.status,
        description: m.description, transfer_credit: m.transfer_credit, invest_move: m.invest_move, ref_month: m.ref_month, ref_year: m.ref_year,
        installment_no: m.installment_no, installment_of: m.installment_of, card_invoice_id: invoiceId,
      };

      let row = byExt.get(m.external_id);
      if (!row) {
        const kind = ctx?.ownTransfers.has(m.external_id) ? 'transfer' : m.kind;
        row = orphans.find((o) => !seen.has(o.id) && o.kind === kind && Number(o.amount_cents) === m.amount_cents
          && (o.installment_no ?? null) === m.installment_no && dayDiff(o.date, m.date) <= MATCH_WINDOW_DAYS);
      }
      if (ctx?.ownTransfers.has(m.external_id)) {
        // só mudou de conta dentro da carteira: não é gasto nem receita, nem baixa de fixo
        fields.kind = 'transfer';
        fields.transfer_credit = m.kind === 'income' || m.transfer_credit;
        if (row?.recurrence_id) Object.assign(fields, { recurrence_id: null, occ_month: null, occ_year: null });
        if (row && !row.category_user_at) fields.category_id = null;
      } else if (row?.recurrence_id || (ctx?.keepTransfers && row?.kind === 'transfer')) {
        // já ligado a um fixo: o tipo fica como estava, senão a baixa se perderia
        fields.kind = row.kind;
        fields.transfer_credit = row.transfer_credit;
      }
      // estorno no cartão devolve um gasto: vai pra categoria de despesa, não pra receita
      const isRefund = t.account.kind === 'card' && fields.kind === 'income';
      const categoryId = nextCategory({ ...m, kind: isRefund ? 'expense' : String(fields.kind) }, row ?? null, t.learned, t.categories);
      if (categoryId !== undefined) fields.category_id = categoryId;
      if (row) {
        seen.add(row.id);
        const changed = Object.keys(fields)
          .some((k) => String(fields[k] ?? '') !== String((row as unknown as Record<string, unknown>)[k] ?? ''));
        if (changed) {
          const upd = await db.from('transactions').update(fields).eq('id', row.id);
          if (upd.error) throw upd.error;
          result.updated += 1;
        }
      } else {
        toInsert.push({
          category_id: null, ...fields, wallet_id: t.walletId, account_id: t.account.id, external_source: SOURCE, source: 'import',
          // quem conectou o banco não é necessariamente quem gastou: fica em aberto
          member_id: null, created_by: t.ownerId,
        });
      }
    } catch (e) {
      result.errors.push(`${m.date} ${m.description}: ${(e as Error).message}`);
    }
  }

  for (let i = 0; i < toInsert.length; i += 200) {
    const chunk = toInsert.slice(i, i + 200);
    const ins = await db.from('transactions').insert(chunk);
    if (!ins.error) { result.created += chunk.length; continue; }
    // um lançamento ruim (ex.: fatura paga/mês fechado) não derruba o lote inteiro
    for (const r of chunk) {
      const one = await db.from('transactions').insert(r);
      if (one.error) result.errors.push(`${r.date} ${r.description}: ${one.error.message}`);
      else result.created += 1;
    }
  }

  const gone = existing.filter((r) => oldest != null && r.date >= oldest && !seen.has(r.id) && (!r.external_id || !remoteIds.has(r.external_id)));
  for (const r of gone) {
    const del = await db.from('transactions').delete().eq('id', r.id);
    if (del.error) result.errors.push(`${r.date} ${r.description}: ${del.error.message}`);
    else result.deleted += 1;
  }
  return result;
}

/** Importa todas as contas ligadas (com data de corte) de uma carteira. */
export async function importWallet(db: SupabaseClient, walletId: string): Promise<ImportResult & { accounts: number }> {
  const links = await db.from('bank_accounts')
    .select('id, external_account_id, import_from, account_id, connection_id, last_import_at, bank_connections(created_by, credential_id), accounts(id, kind, closing_day, due_day)')
    .eq('wallet_id', walletId).not('account_id', 'is', null).not('import_from', 'is', null);
  if (links.error) throw links.error;

  const [cats, chosen] = await Promise.all([
    db.from('categories').select('id, name, kind').eq('wallet_id', walletId).eq('archived', false),
    selectAll<UserChoice>((from, to) => db.from('transactions').select('description, kind, date, category_id, category_user_at')
      .eq('wallet_id', walletId).eq('source', 'import').not('category_user_at', 'is', null).not('category_id', 'is', null)
      .order('category_user_at', { ascending: false }).order('id').range(from, to)),
  ]);
  if (cats.error) throw cats.error;
  const categories = (cats.data ?? []) as CategoryRef[];
  const learned = learnCategories(chosen);

  const owners = [...new Set((links.data ?? [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((l) => (l as any).bank_connections?.created_by as string | null).filter((id): id is string => !!id))];
  const people = await db.from('profiles').select('id, name').in('id', owners);
  if (people.error) throw people.error;
  const nameOf = new Map((people.data ?? []).map((p) => [p.id as string, p.name as string | null]));

  const total: ImportResult & { accounts: number } = { created: 0, updated: 0, deleted: 0, errors: [], accounts: 0 };
  // 1º lê todas as contas, pra casar as transferências entre elas; só depois grava
  const batches: { linkId: string; target: ImportTarget; remote: MappedTx[] }[] = [];
  let keepTransfers = false;
  const recent = addDaysISO(spDateISO(new Date()), -RESYNC_DAYS);
  await Promise.all((links.data ?? []).map(async (l) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const acc = (l as any).accounts as CardAccount | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conn = (l as any).bank_connections as { created_by: string | null; credential_id: string | null } | null;
    if (!acc) return;
    try {
      const importFrom = l.import_from as string;
      const target: ImportTarget = {
        walletId, account: acc, externalAccountId: l.external_account_id as string,
        importFrom, syncFrom: l.last_import_at && recent > importFrom ? recent : importFrom, ownerId: conn?.created_by ?? null,
        creds: await credsForConnection(db, conn?.credential_id),
        categories, learned,
      };
      batches.push({ linkId: l.id as string, target, remote: await fetchRemote(target) });
    } catch (e) {
      keepTransfers = true;
      total.errors.push((e as Error).message);
    }
  }));
  const moves = batches.filter((b) => b.target.account.kind !== 'card').flatMap((b) => b.remote.map((m) => ({
    id: m.external_id, accountId: b.target.account.id, date: m.date, amountCents: m.amount_cents, description: m.description,
    incoming: m.kind === 'income' || m.transfer_credit, ownerName: nameOf.get(b.target.ownerId ?? '') ?? null,
  })));
  const loans = await db.from('bank_loans').select('connection_id, contract_cents, contract_date').eq('wallet_id', walletId);
  if (loans.error) total.errors.push(`empréstimos: ${loans.error.message}`);
  const deposits = loanDeposits(
    moves,
    (loans.data ?? []).filter((l) => l.contract_cents && l.contract_date)
      .map((l) => ({ contractCents: Number(l.contract_cents), contractDate: l.contract_date as string, connectionId: l.connection_id as string })),
    new Map((links.data ?? []).map((l) => [l.account_id as string, l.connection_id as string])),
  );
  const ownTransfers = new Set([...pairOwnTransfers(moves), ...pairPassThrough(moves), ...deposits]);

  // cartões cuja fatura o banco publica: a situação vem dele, não do pagamento importado
  const billed = new Set<string>();
  for (const { linkId, target, remote } of batches) {
    try {
      const r = await importAccount(db, target, { remote, ownTransfers, keepTransfers });
      total.created += r.created; total.updated += r.updated; total.deleted += r.deleted;
      total.errors.push(...r.errors);
      total.accounts += 1;
      await db.from('bank_accounts').update({ last_import_at: new Date().toISOString() }).eq('id', linkId);
      if (target.account.kind === 'card'
        && await syncBills(db, target.creds, target.externalAccountId, target.account, spDateISO(new Date()))) {
        billed.add(target.account.id);
      }
    } catch (e) {
      total.errors.push((e as Error).message);
    }
  }

  // conciliação: fixos com regra aprendida e faturas pagas pelo pagamento importado
  try { total.fixosLinked = await autoLinkRecurrences(db, walletId, spDateISO(new Date())); }
  catch (e) { total.errors.push(`fixos: ${(e as Error).message}`); }
  try { total.invoicesPaid = await markPaidInvoices(db, walletId, billed); }
  catch (e) { total.errors.push(`faturas: ${(e as Error).message}`); }
  return total;
}

/**
 * Conta do app ligada a uma conta do banco, com corte já em vigor na data?
 * Nesses casos o lançamento manual é bloqueado — o banco manda.
 */
export async function bankManagedSince(db: SupabaseClient, accountId: string): Promise<string | null> {
  const r = await db.from('bank_accounts').select('import_from').eq('account_id', accountId).maybeSingle();
  if (r.error) throw r.error;
  return (r.data?.import_from as string | null) ?? null;
}
