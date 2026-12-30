// Operações de escrita no domínio financeiro a partir do backend (bot / cron).
// Espelha a lógica de FinanceContext.tsx (refFor / ensureInvoice / markRecurrence).
import { randomUUID } from 'node:crypto';
import { admin } from './supabaseAdmin.js';
import { bankManagedSince } from './bankImport.js';
import { matchTextFrom } from './bankReconcile.js';
import { purchaseKey } from './core.generated.js';
import {
  addMonthsISO, invoiceDates, isoParts, recurrenceDueISO, resolveInvoiceRef, splitInstallments,
} from './shared.js';

export interface AccountRow {
  id: string; wallet_id: string; name: string; kind: 'cash' | 'checking' | 'card';
  closing_day: number | null; due_day: number | null; archived: boolean;
  opening_balance_cents: number | null;
}
export interface RecurrenceRow {
  id: string; wallet_id: string; description: string; kind: 'income' | 'expense';
  amount_cents: number; category_id: string | null; account_id: string | null;
  day: number; start_date: string; end_date: string | null; active: boolean;
  autopay: boolean; shared: boolean;
  installments_total: number | null; installments_done: number | null;
}
export interface InvoiceRow {
  id: string; account_id: string; ref_month: number; ref_year: number; status: string;
}

export interface WalletBundle {
  accounts: AccountRow[];
  categories: { id: string; name: string; kind: string }[];
  recurrences: RecurrenceRow[];
  invoices: InvoiceRow[];
  memberIds: string[];
}

export async function loadWalletBundle(walletId: string): Promise<WalletBundle> {
  const db = admin();
  const [accs, cats, recs, invs, mems] = await Promise.all([
    db.from('accounts').select('id, wallet_id, name, kind, closing_day, due_day, archived, opening_balance_cents').eq('wallet_id', walletId),
    db.from('categories').select('id, name, kind').eq('wallet_id', walletId).eq('archived', false),
    db.from('recurrences').select('*').eq('wallet_id', walletId).eq('active', true),
    db.from('card_invoices').select('id, account_id, ref_month, ref_year, status').eq('wallet_id', walletId),
    db.from('wallet_members').select('user_id').eq('wallet_id', walletId),
  ]);
  for (const r of [accs, cats, recs, invs, mems]) if (r.error) throw r.error;
  return {
    accounts: (accs.data ?? []) as AccountRow[],
    categories: (cats.data ?? []) as { id: string; name: string; kind: string }[],
    recurrences: (recs.data ?? []) as RecurrenceRow[],
    invoices: (invs.data ?? []) as InvoiceRow[],
    memberIds: ((mems.data ?? []) as { user_id: string }[]).map((m) => m.user_id),
  };
}

export function refFor(
  dateISO: string, account: Pick<AccountRow, 'kind' | 'closing_day' | 'due_day'>,
  explicit?: { refMonth?: number | null; refYear?: number | null },
): { refMonth: number; refYear: number } {
  if (account.kind === 'card') {
    const closing = account.closing_day ?? 1;
    return resolveInvoiceRef(dateISO, closing, account.due_day ?? closing);
  }
  if (explicit?.refMonth && explicit?.refYear) return { refMonth: explicit.refMonth, refYear: explicit.refYear };
  const { y, m } = isoParts(dateISO);
  return { refMonth: m + 1, refYear: y };
}

export async function ensureInvoice(walletId: string, card: AccountRow, dateISO: string): Promise<string> {
  const db = admin();
  const closing = card.closing_day ?? 1;
  const due = card.due_day ?? closing;
  const { refMonth, refYear } = resolveInvoiceRef(dateISO, closing, due);

  const found = await db.from('card_invoices').select('id')
    .eq('account_id', card.id).eq('ref_year', refYear).eq('ref_month', refMonth).maybeSingle();
  if (found.data) return found.data.id as string;

  const { closingDate, dueDate } = invoiceDates(refMonth, refYear, closing, due);
  const ins = await db.from('card_invoices').insert({
    wallet_id: walletId, account_id: card.id, ref_month: refMonth, ref_year: refYear,
    closing_date: closingDate, due_date: dueDate, status: 'open',
  }).select('id').single();

  if (ins.error) {
    if (ins.error.code === '23505') {
      const again = await db.from('card_invoices').select('id')
        .eq('account_id', card.id).eq('ref_year', refYear).eq('ref_month', refMonth).single();
      if (again.data) return again.data.id as string;
    }
    throw ins.error;
  }
  return ins.data.id as string;
}

export interface EntryInput {
  kind: 'income' | 'expense';
  description: string;
  amountCents: number;
  accountId: string | null;
  categoryId: string | null;
  dateISO: string;
  note: string | null;
  installments?: number | null;
  /** parcela em que a compra está agora (1 = compra nova). Só o bot omite (sempre 1). */
  installmentStart?: number | null;
  shared?: boolean | null;
  /** quem pagou/recebeu. Omitido (bot) = quem lançou; `null` explícito (app) = sem responsável. */
  memberId?: string | null;
  status?: 'pending' | 'cleared';
  /** competência manual (só para não-cartão). Omitido = derivado da data. */
  refMonth?: number | null;
  refYear?: number | null;
  /** Orçamento 50/30/20: sobrescreve o grupo da categoria só pra este lançamento. */
  budgetGroup?: 'necessidade' | 'desejo' | null;
}

/** Cria um lançamento (bot: avulso com parcelas/divisão opcionais; app: espelha addTransaction). */
export async function insertEntry(
  bundle: WalletBundle, walletId: string, createdBy: string, entry: EntryInput, source: string,
): Promise<{ accountName: string; onCard: boolean; parts: number }> {
  const db = admin();
  const spending = bundle.accounts.filter((a) => a.kind !== 'card' && !a.archived);
  let account =
    (entry.accountId && bundle.accounts.find((a) => a.id === entry.accountId)) || spending[0];
  // receita nunca cai na fatura de um cartão — não faz sentido "receber" ali,
  // e criaria uma invoice pra um recebimento (bug real: já aconteceu via
  // picker do bot, que oferecia cartão como opção pra receita).
  if (entry.kind === 'income' && account?.kind === 'card') account = spending[0] ?? account;
  if (!account) throw new Error('Nenhuma conta disponível nesta carteira.');

  // conta ligada ao banco (Open Finance): a partir do corte, o lançamento vem do banco
  const managedSince = source !== 'import' ? await bankManagedSince(db, account.id) : null;
  if (managedSince && entry.dateISO >= managedSince) {
    throw new Error(`${account.name} está ligada ao banco: os lançamentos a partir de `
      + `${managedSince.split('-').reverse().join('/')} chegam sozinhos (1x por dia). Use outra conta ou só classifique o que chegar.`);
  }

  const onCard = account.kind === 'card';
  const n = onCard && entry.installments && entry.installments > 1 ? Math.min(entry.installments, 60) : 1;
  // parcela atual: só materializa da `start` até a `n` (parcelas já pagas ficam de fora)
  const start = Math.min(Math.max(1, Math.floor(entry.installmentStart ?? 1)), n);
  const parts = splitInstallments(entry.amountCents, n);
  const group = n > 1 ? randomUUID() : null;
  const status = entry.status ?? 'cleared';
  const memberId = entry.memberId === undefined ? createdBy : entry.memberId;
  const baseDesc = entry.description ?? '';

  const isShared = entry.kind === 'expense' && entry.shared === true;
  for (let k = 0; k <= n - start; k += 1) {
    const no = start + k;                                  // nº da parcela (1..n)
    const dISO = n > 1 ? addMonthsISO(entry.dateISO, k) : entry.dateISO;
    const invoiceId = onCard ? await ensureInvoice(walletId, account, dISO) : null;
    const ref = refFor(dISO, account, { refMonth: entry.refMonth, refYear: entry.refYear });
    const { error } = await db.from('transactions').insert({
      wallet_id: walletId, account_id: account.id, kind: entry.kind, amount_cents: parts[no - 1],
      date: dISO, ref_month: ref.refMonth, ref_year: ref.refYear, status,
      description: n > 1 ? `${baseDesc} (${no}/${n})` : baseDesc,
      category_id: entry.categoryId, member_id: memberId, created_by: createdBy,
      card_invoice_id: invoiceId, note: entry.note, source, shared: isShared,
      installment_group: group, installment_no: n > 1 ? no : null, installment_of: n > 1 ? n : null,
      budget_group: entry.budgetGroup ?? null,
    });
    if (error) throw error;
  }
  return { accountName: account.name, onCard, parts: n };
}

/**
 * Cria/atualiza a transação de uma ocorrência de recorrência.
 * `month` é 0-11. Espelha upsertRecurrenceTx do FinanceContext.
 * `status` default 'cleared' (pagar/receber); 'pending' = só informar o valor
 * do mês (setRecurrenceOccurrenceAmount), sem mexer no saldo.
 */
export async function markOccurrence(
  bundle: WalletBundle, walletId: string, rec: RecurrenceRow,
  month: number, year: number, amountCents: number, memberId: string | null, createdBy: string, source: string,
  paidOnISO?: string, shared?: boolean, status: 'pending' | 'cleared' = 'cleared',
  accountIdOverride?: string | null,
): Promise<{ created: boolean; onCard: boolean }> {
  const db = admin();

  // conta: override do diálogo de pagamento > conta da recorrência > 1ª conta de dinheiro
  const spending = bundle.accounts.filter((a) => a.kind !== 'card' && !a.archived);
  const overrideAcc = accountIdOverride ? bundle.accounts.find((a) => a.id === accountIdOverride) : null;
  let account = overrideAcc || (rec.account_id && bundle.accounts.find((a) => a.id === rec.account_id)) || spending[0];
  // receita fixa (ex.: salário) nunca cai na fatura de um cartão
  if (rec.kind === 'income' && account?.kind === 'card') account = spending[0] ?? account;
  if (!account) throw new Error('Escolha uma forma de pagamento para esta recorrência.');
  const onCard = account.kind === 'card';

  const dueISO = recurrenceDueISO(year, month, rec.day);
  const chargeISO = paidOnISO ?? dueISO;                            // dia da baixa

  // conta ligada ao banco: a baixa não cria lançamento — liga o fixo ao que veio do banco.
  // Zero é "não teve esse mês": não há o que procurar no extrato, só registra a ocorrência.
  const managedSince = amountCents > 0 ? await bankManagedSince(db, account.id) : null;
  if (managedSince && dueISO >= managedSince && status === 'cleared') {
    await linkOccurrenceToImported(walletId, rec, month, year, account, dueISO, amountCents, shared, managedSince);
    return { created: false, onCard };
  }

  // âncora estável da ocorrência: recurrence_id + occ_month/occ_year
  const existing = await db.from('transactions').select('id, status, source')
    .eq('recurrence_id', rec.id).eq('occ_month', month + 1).eq('occ_year', year).maybeSingle();
  if (amountCents === 0 && existing.data?.source === 'import') {
    throw new Error(`"${rec.description}" já está ligado a um lançamento do banco nesse mês. Desmarque antes de zerar.`);
  }
  // nunca rebaixa uma ocorrência já paga para pendente
  const nextStatus: 'pending' | 'cleared' = existing.data?.status === 'cleared' ? 'cleared' : status;

  const ref = onCard ? refFor(chargeISO, account) : { refMonth: month + 1, refYear: year };
  // data-caixa = dia da baixa (não o vencimento): senão um recebimento marcado
  // antes do dia de vencimento fica com data futura e some do saldo/projeção.
  const cashDateISO = nextStatus === 'cleared' ? chargeISO : dueISO;

  if (onCard && nextStatus === 'cleared') {
    const target = bundle.invoices.find(
      (i) => i.account_id === account.id && i.ref_month === ref.refMonth && i.ref_year === ref.refYear,
    );
    if (target && target.status !== 'open') {
      throw new Error(
        `A fatura ${String(ref.refMonth).padStart(2, '0')}/${ref.refYear} está `
        + `${target.status === 'paid' ? 'paga' : 'fechada'}. Reabra a fatura ou lance manualmente.`,
      );
    }
  }

  const isShared = rec.kind === 'expense' && (shared ?? rec.shared) === true;

  if (existing.data) {
    const patch: Record<string, unknown> = { amount_cents: amountCents, status: nextStatus, source, shared: isShared };
    if (nextStatus === 'cleared') { patch.member_id = memberId; patch.date = cashDateISO; }
    if (overrideAcc && !onCard) patch.account_id = account.id;
    if (paidOnISO) {
      patch.ref_month = ref.refMonth;
      patch.ref_year = ref.refYear;
      if (onCard) patch.card_invoice_id = await ensureInvoice(walletId, account, chargeISO);
    }
    const { error } = await db.from('transactions').update(patch).eq('id', existing.data.id);
    if (error) throw error;
    return { created: false, onCard };
  }

  const invoiceId = onCard ? await ensureInvoice(walletId, account, chargeISO) : null;
  const { error } = await db.from('transactions').insert({
    wallet_id: walletId, account_id: account.id, kind: rec.kind, amount_cents: amountCents,
    date: cashDateISO, ref_month: ref.refMonth, ref_year: ref.refYear, status: nextStatus,
    description: rec.description, category_id: rec.category_id,
    member_id: nextStatus === 'cleared' ? memberId : null,
    recurrence_id: rec.id, occ_month: month + 1, occ_year: year,
    card_invoice_id: invoiceId, created_by: createdBy, source, shared: isShared,
  });
  if (error) throw error;
  return { created: true, onCard };
}

/** Apaga a transação da ocorrência (recurrence_id + occ_month/occ_year), se houver. */
export async function unmarkOccurrence(walletId: string, recurrenceId: string, month: number, year: number): Promise<void> {
  const db = admin();
  // lançamento que veio do banco não some ao desfazer a baixa — só perde o vínculo com o fixo
  // e não volta a ser ligado sozinho. A regra aprendida cai junto: foi ela (ou o valor) que errou.
  const { data: wasLinked } = await db.from('transactions').select('id')
    .eq('wallet_id', walletId).eq('recurrence_id', recurrenceId).eq('occ_month', month + 1).eq('occ_year', year)
    .eq('source', 'import');
  if (wasLinked?.length) {
    const forget = await db.from('recurrences').update({ match_text: null }).eq('id', recurrenceId).eq('wallet_id', walletId);
    if (forget.error) throw forget.error;
  }
  const unlink = await db.from('transactions')
    .update({ recurrence_id: null, occ_month: null, occ_year: null, recurrence_unlinked_at: new Date().toISOString() })
    .eq('wallet_id', walletId).eq('recurrence_id', recurrenceId).eq('occ_month', month + 1).eq('occ_year', year)
    .eq('source', 'import');
  if (unlink.error) throw unlink.error;
  const { error } = await db.from('transactions').delete()
    .eq('wallet_id', walletId).eq('recurrence_id', recurrenceId).eq('occ_month', month + 1).eq('occ_year', year)
    .neq('source', 'import');
  if (error) throw error;
}

/**
 * Baixa de fixo numa conta ligada ao banco: em vez de criar lançamento, acha o
 * lançamento importado que corresponde à ocorrência (mesma conta e tipo, ainda
 * sem fixo, perto do vencimento) e liga os dois. Valor igual ganha; senão o
 * mais próximo, até 30% de diferença (fixo de valor variável: luz, água…).
 */
async function linkOccurrenceToImported(
  walletId: string, rec: RecurrenceRow, month: number, year: number, account: AccountRow,
  dueISO: string, amountCents: number, shared: boolean | undefined, managedSince: string,
): Promise<void> {
  const db = admin();
  const already = await db.from('transactions').select('id, source')
    .eq('recurrence_id', rec.id).eq('occ_month', month + 1).eq('occ_year', year).maybeSingle();
  if (already.data?.source === 'import') return;
  // valor "previsto" informado antes (pendente, manual): dá lugar ao lançamento do banco
  if (already.data) await db.from('transactions').delete().eq('id', already.data.id);

  const from = addDaysISO(dueISO, -15);
  const to = addDaysISO(dueISO, 15);
  const { data, error } = await db.from('transactions')
    .select('id, amount_cents, date, category_user_at, description')
    .eq('wallet_id', walletId).eq('account_id', account.id).eq('source', 'import').eq('kind', rec.kind)
    .is('recurrence_id', null).gte('date', from > managedSince ? from : managedSince).lte('date', to);
  if (error) throw error;

  const target = amountCents > 0 ? amountCents : Number(rec.amount_cents);
  const ranked = (data ?? [])
    .map((t) => ({ ...t, gap: Math.abs(Number(t.amount_cents) - target) }))
    .filter((t) => t.gap <= target * 0.3)
    .sort((a, b) => a.gap - b.gap || Math.abs(Date.parse(a.date) - Date.parse(dueISO)) - Math.abs(Date.parse(b.date) - Date.parse(dueISO)));
  const pick = ranked[0];
  if (!pick) {
    throw new Error(`Ainda não chegou do banco um lançamento parecido com "${rec.description}" em ${account.name} `
      + `perto do vencimento (${dueISO.split('-').reverse().join('/')}). O banco sincroniza 1x por dia.`);
  }
  const { error: upErr } = await db.from('transactions').update({
    recurrence_id: rec.id, occ_month: month + 1, occ_year: year, recurrence_unlinked_at: null,
    shared: rec.kind === 'expense' && (shared ?? rec.shared) === true,
    // a categoria do fixo vale mais que a automática, nunca mais que a escolhida
    ...(pick.category_user_at || !rec.category_id ? {} : { category_id: rec.category_id }),
  }).eq('id', pick.id);
  if (upErr) throw upErr;

  // aprende a regra na primeira ligação: os próximos meses a importação liga sozinha
  // Pix pra uma pessoa não ensina nada: ela pode receber por outros motivos
  const rule = /\bpix\b|transfer/i.test(String(pick.description ?? '')) ? null : matchTextFrom(String(pick.description ?? ''));
  if (rule) {
    await db.from('recurrences').update({ match_text: rule }).eq('id', rec.id);
  }
}

const addDaysISO = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Liga à conta fixa o lançamento do banco que a pessoa apontou. Não cria regra: quem
 * recebeu hoje pode receber amanhã por outro motivo.
 */
export async function linkOccurrence(
  walletId: string, rec: RecurrenceRow, month: number, year: number, transactionId: string,
): Promise<void> {
  const db = admin();
  const tx = await db.from('transactions').select('id, kind, recurrence_id, category_user_at, shared')
    .eq('id', transactionId).eq('wallet_id', walletId).eq('source', 'import').maybeSingle();
  if (tx.error) throw tx.error;
  if (!tx.data) throw new Error('Lançamento não encontrado.');
  if (tx.data.kind !== rec.kind) throw new Error('Este lançamento é de outro tipo.');
  if (tx.data.recurrence_id) throw new Error('Este lançamento já é de outra conta fixa.');
  const there = await db.from('transactions').select('id, source, amount_cents')
    .eq('wallet_id', walletId).eq('recurrence_id', rec.id).eq('occ_month', month + 1).eq('occ_year', year);
  if (there.error) throw there.error;
  if ((there.data ?? []).some((t) => t.source === 'import')) throw new Error(`${rec.description} já tem um lançamento neste mês.`);
  // "não teve" ou valor informado antes: dá lugar ao lançamento de verdade
  for (const t of there.data ?? []) {
    const del = await db.from('transactions').delete().eq('id', t.id);
    if (del.error) throw del.error;
  }
  const upd = await db.from('transactions').update({
    recurrence_id: rec.id, occ_month: month + 1, occ_year: year, recurrence_unlinked_at: null,
    ...(rec.kind === 'expense' && rec.shared ? { shared: true } : {}),
    ...(tx.data.category_user_at || !rec.category_id ? {} : { category_id: rec.category_id }),
  }).eq('id', transactionId);
  if (upd.error) throw upd.error;
}

/** "Este Pix é o aluguel?" — não: o app não pergunta nem liga este lançamento de novo. */
export async function dismissFixo(walletId: string, transactionId: string): Promise<void> {
  const { error } = await admin().from('transactions').update({ recurrence_unlinked_at: new Date().toISOString() })
    .eq('id', transactionId).eq('wallet_id', walletId).is('recurrence_id', null);
  if (error) throw error;
}

/** Existe alguma transação (pendente ou não) para a ocorrência deste mês? */
export async function occurrenceTx(
  recId: string, month: number, year: number,
): Promise<{ id: string; status: string; amount_cents: number } | null> {
  const db = admin();
  const { data } = await db.from('transactions').select('id, status, amount_cents')
    .eq('recurrence_id', recId).eq('occ_month', month + 1).eq('occ_year', year).maybeSingle();
  return data ?? null;
}

export interface EntryPatch {
  description?: string;
  amountCents?: number;
  categoryId?: string | null;
  memberId?: string | null;
  status?: 'pending' | 'cleared';
  note?: string | null;
  shared?: boolean;
  dateISO?: string;
  accountId?: string;
  refMonth?: number;
  refYear?: number;
  /** Orçamento 50/30/20: sobrescreve o grupo da categoria só pra este lançamento. */
  budgetGroup?: 'necessidade' | 'desejo' | null;
  /** de alguém de fora da carteira; null = é nosso */
  otherPersonId?: string | null;
  /** quanto é dessa pessoa: null = tudo, 0 = nada (compra nossa no cartão que ela usa) */
  otherCents?: number | null;
}

/** Atualiza um lançamento avulso. Espelha updateTransaction do FinanceContext. */
export async function updateEntry(bundle: WalletBundle, walletId: string, id: string, patch: EntryPatch): Promise<void> {
  const db = admin();
  const { data: current, error: curErr } = await db.from('transactions')
    .select('id, kind, date, account_id, recurrence_id, occ_month, occ_year, source, category_id, amount_cents, description, ref_month, ref_year, installment_no, installment_of')
    .eq('id', id).eq('wallet_id', walletId).maybeSingle();
  if (curErr) throw curErr;
  if (!current) throw new Error('Lançamento não encontrado.');
  // veio do banco: valor, data, conta e situação são do banco — só a classificação é editável
  if (current.source === 'import' && (patch.amountCents !== undefined || patch.dateISO !== undefined
    || patch.accountId !== undefined || patch.status !== undefined || patch.refMonth !== undefined)) {
    throw new Error('Esse lançamento veio do banco: dá pra mudar categoria e quem gastou, mas não valor, data ou conta.');
  }

  const row: Record<string, unknown> = {};
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.amountCents !== undefined) row.amount_cents = patch.amountCents;
  if (patch.categoryId !== undefined) {
    row.category_id = patch.categoryId;
    // só conta como escolha se mudou: salvar outro campo não "trava" a categoria automática
    if (current.source === 'import' && patch.categoryId !== current.category_id) {
      row.category_user_at = new Date().toISOString();
    }
  }
  if (patch.memberId !== undefined) row.member_id = patch.memberId;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.note !== undefined) row.note = patch.note;
  if (patch.shared !== undefined) row.shared = current.kind === 'income' ? false : patch.shared;
  if (patch.budgetGroup !== undefined) row.budget_group = patch.budgetGroup;

  const mark = await otherMark(walletId, Number(current.amount_cents), patch);
  Object.assign(row, mark);

  const nextDate = patch.dateISO ?? current.date;
  const nextAccountId = patch.accountId ?? current.account_id;
  if (patch.dateISO !== undefined) row.date = patch.dateISO;
  if (patch.accountId !== undefined) row.account_id = patch.accountId;

  const acc = bundle.accounts.find((a) => a.id === nextAccountId);
  // a devolução que veio do banco é uma entrada no cartão, e dá pra classificar
  if (current.kind === 'income' && acc?.kind === 'card' && current.source !== 'import') {
    throw new Error('Receita não pode ser lançada numa conta de cartão.');
  }
  if (patch.dateISO !== undefined || patch.accountId !== undefined) {
    row.card_invoice_id = acc?.kind === 'card' ? await ensureInvoice(walletId, acc, nextDate) : null;
  }

  // Lançamento de recorrência não-cartão: a competência fica presa à âncora da
  // ocorrência (occ_month/occ_year), não à data.
  // O do banco já está no mês em que o dinheiro saiu, mesmo que pague a conta de outro.
  const pinnedToOcc = current.source !== 'import' && current.recurrence_id && acc?.kind !== 'card' && current.occ_month != null;
  if (pinnedToOcc) {
    row.ref_month = current.occ_month;
    row.ref_year = current.occ_year;
  } else if (patch.refMonth && patch.refYear && acc?.kind !== 'card') {
    row.ref_month = patch.refMonth;
    row.ref_year = patch.refYear;
  } else if (patch.dateISO !== undefined || patch.accountId !== undefined) {
    const ref = acc
      ? refFor(nextDate, acc, { refMonth: patch.refMonth, refYear: patch.refYear })
      : refFor(nextDate, { kind: 'checking', closing_day: null, due_day: null }, { refMonth: patch.refMonth, refYear: patch.refYear });
    row.ref_month = ref.refMonth;
    row.ref_year = ref.refYear;
  }

  const { error } = await db.from('transactions').update(row).eq('id', id);
  if (error) throw error;
  if (mark && (current.installment_of ?? 0) > 1) await markOtherParcels(walletId, current, mark);
}

const IDS_PER_CALL = 100;

interface OtherMark { other_person_id?: string | null; other_cents?: number | null }

/** De quem é o lançamento, conferido. Null = o pedido não fala disso. */
async function otherMark(walletId: string, amountCents: number, patch: EntryPatch): Promise<OtherMark | null> {
  if (patch.otherPersonId === undefined && patch.otherCents === undefined) return null;
  const mark: OtherMark = {};
  if (patch.otherPersonId !== undefined) {
    if (patch.otherPersonId) {
      const { data, error } = await admin().from('other_people').select('id').eq('id', patch.otherPersonId).eq('wallet_id', walletId).maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('Pessoa não encontrada.');
    }
    mark.other_person_id = patch.otherPersonId;
  }
  if (patch.otherCents !== undefined) {
    if (patch.otherCents !== null && !(Number.isInteger(patch.otherCents) && patch.otherCents >= 0 && patch.otherCents <= amountCents)) {
      throw new Error('A parte da outra pessoa precisa caber no valor do lançamento.');
    }
    mark.other_cents = patch.otherCents;
  }
  return mark;
}

interface ParcelRow {
  id: string; account_id: string; description: string | null; ref_month: number; ref_year: number;
  installment_no: number | null; installment_of: number | null;
}
const keyOfRow = (r: ParcelRow) => purchaseKey({
  description: r.description ?? '', installmentNo: r.installment_no, installmentOf: r.installment_of, refMonth: r.ref_month, refYear: r.ref_year,
});

/** As outras parcelas da compra são da mesma pessoa. Mês fechado fica como está. */
async function markOtherParcels(walletId: string, current: ParcelRow, mark: OtherMark): Promise<void> {
  const db = admin();
  const [parcels, locks] = await Promise.all([
    db.from('transactions').select('id, account_id, description, ref_month, ref_year, installment_no, installment_of')
      .eq('wallet_id', walletId).eq('account_id', current.account_id).eq('installment_of', current.installment_of),
    db.from('period_locks').select('ref_month, ref_year').eq('wallet_id', walletId),
  ]);
  for (const r of [parcels, locks]) if (r.error) throw r.error;
  const locked = new Set((locks.data ?? []).map((l) => `${l.ref_year}-${l.ref_month}`));
  const key = keyOfRow(current);
  const ids = ((parcels.data ?? []) as ParcelRow[])
    .filter((r) => r.id !== current.id && keyOfRow(r) === key && !locked.has(`${r.ref_year}-${r.ref_month}`)).map((r) => r.id);
  if (ids.length === 0) return;
  const { error } = await db.from('transactions').update(mark).in('id', ids);
  if (error) throw error;
}

/**
 * Diz o que são vários gastos de uma vez. Conta como escolha mesmo quando a categoria não
 * muda ("é Outros mesmo"): o app não pergunta de novo e a importação não troca sozinha.
 */
export async function categorizeEntries(walletId: string, ids: string[], categoryId: string): Promise<void> {
  const db = admin();
  const { data: category, error: catErr } = await db.from('categories').select('id, kind')
    .eq('id', categoryId).eq('wallet_id', walletId).maybeSingle();
  if (catErr) throw catErr;
  if (!category) throw new Error('Categoria não encontrada.');
  for (let i = 0; i < ids.length; i += IDS_PER_CALL) {
    const { error } = await db.from('transactions')
      .update({ category_id: categoryId, category_user_at: new Date().toISOString() })
      .eq('wallet_id', walletId).eq('kind', category.kind).in('id', ids.slice(i, i + IDS_PER_CALL));
    if (error) throw error;
  }
}

/** Apaga um lançamento; se for perna de pagamento de fatura, reabre a fatura e apaga o par. */
export async function deleteEntry(walletId: string, id: string): Promise<void> {
  const db = admin();
  const { data: tx } = await db.from('transactions').select('id, transfer_peer_id, source')
    .eq('id', id).eq('wallet_id', walletId).maybeSingle();
  if (tx?.source === 'import') {
    throw new Error('Esse lançamento veio do banco e volta na próxima sincronização — não dá pra apagar.');
  }
  if (tx?.transfer_peer_id) {
    const { data: inv } = await db.from('card_invoices').select('id')
      .eq('wallet_id', walletId).in('paid_transaction_id', [id, tx.transfer_peer_id]).maybeSingle();
    if (inv) await db.from('card_invoices').update({ status: 'open', paid_transaction_id: null }).eq('id', inv.id);
    await db.from('transactions').delete().eq('id', tx.transfer_peer_id);
  }
  const { error } = await db.from('transactions').delete().eq('id', id).eq('wallet_id', walletId);
  if (error) throw error;
}

/**
 * Paga a fatura de um cartão: transferência da conta de origem pro cartão + fecha a fatura.
 * `realAmountCents` = valor de verdade da fatura (ex.: conferido com o banco), quando diferente
 * da soma dos lançamentos — nesse caso cria um "Ajuste de fatura" pela diferença, ligado à mesma
 * fatura, pra ela fechar exatamente nesse valor antes de transferir. Sem isso, "quanto foi gasto
 * no cartão" e "quanto foi pago de verdade" ficariam divergentes pra sempre naquele mês.
 */
export async function payInvoice(
  walletId: string, cardId: string, cardName: string, fromAccountId: string,
  month: number, year: number, dateISO: string, memberId: string | null, createdBy: string,
  realAmountCents?: number | null,
): Promise<void> {
  const db = admin();
  const managedSince = await bankManagedSince(db, fromAccountId);
  if (managedSince && dateISO >= managedSince) {
    throw new Error('Essa conta está ligada ao banco: o pagamento da fatura chega sozinho do banco. '
      + 'Se quiser só registrar que a fatura foi paga, use "marcar como paga".');
  }
  const refMonth = month + 1;
  const { data: invoice, error: invErr } = await db.from('card_invoices').select('id, status')
    .eq('wallet_id', walletId).eq('account_id', cardId).eq('ref_month', refMonth).eq('ref_year', year).maybeSingle();
  if (invErr) throw invErr;
  if (!invoice) throw new Error('Não há fatura para este mês.');
  if (invoice.status === 'paid') throw new Error('Fatura já está paga.');

  const { data: posted, error: postedErr } = await db.from('transactions')
    .select('amount_cents').eq('card_invoice_id', invoice.id).eq('kind', 'expense');
  if (postedErr) throw postedErr;
  const postedCents = (posted ?? []).reduce((s, t) => s + Number(t.amount_cents), 0);
  if (postedCents <= 0) throw new Error('Fatura sem lançamentos.');

  const { y: py, m: pm } = isoParts(dateISO);
  const label = `Pagamento fatura ${cardName} ${String(refMonth).padStart(2, '0')}/${year}`;

  let totalToPay = postedCents;
  if (realAmountCents != null && realAmountCents > 0 && realAmountCents !== postedCents) {
    const diff = realAmountCents - postedCents;
    const { error: adjErr } = await db.from('transactions').insert({
      wallet_id: walletId, account_id: cardId, kind: diff > 0 ? 'expense' : 'income',
      amount_cents: Math.abs(diff), date: dateISO, ref_month: refMonth, ref_year: year, status: 'cleared',
      description: 'Ajuste de fatura', member_id: memberId, created_by: createdBy,
      card_invoice_id: invoice.id, source: 'app',
    });
    if (adjErr) throw adjErr;
    totalToPay = realAmountCents;
  }

  const { data: outTx, error: outErr } = await db.from('transactions').insert({
    wallet_id: walletId, account_id: fromAccountId, kind: 'transfer', amount_cents: totalToPay,
    date: dateISO, ref_month: pm + 1, ref_year: py, status: 'cleared', description: label,
    member_id: memberId, created_by: createdBy, transfer_credit: false,
  }).select('id').single();
  if (outErr) throw outErr;

  const { data: inTx, error: inErr } = await db.from('transactions').insert({
    wallet_id: walletId, account_id: cardId, kind: 'transfer', amount_cents: totalToPay,
    date: dateISO, ref_month: pm + 1, ref_year: py, status: 'cleared', description: label,
    member_id: memberId, transfer_peer_id: outTx.id, card_invoice_id: invoice.id, created_by: createdBy,
    transfer_credit: true,
  }).select('id').single();
  if (inErr) throw inErr;

  await db.from('transactions').update({ transfer_peer_id: inTx.id }).eq('id', outTx.id);
  const { error: statusErr } = await db.from('card_invoices')
    .update({ status: 'paid', paid_transaction_id: outTx.id }).eq('id', invoice.id);
  if (statusErr) throw statusErr;
}

export interface RecurrenceInput {
  description: string; kind: 'income' | 'expense'; amountCents: number;
  categoryId?: string | null; accountId?: string | null; day: number;
  startDate: string; endDate?: string | null;
  autopay?: boolean; variableAmount?: boolean; shared?: boolean;
  installmentsTotal?: number | null; installmentsDone?: number; icon?: string | null;
}

/** Cria um fixo (recorrência). Espelha addRecurrence do FinanceContext / POST recurrence de api/v1/crud.ts. */
export async function createRecurrence(walletId: string, input: RecurrenceInput): Promise<void> {
  const db = admin();
  const { error } = await db.from('recurrences').insert({
    wallet_id: walletId, description: input.description, kind: input.kind, amount_cents: input.amountCents,
    category_id: input.categoryId ?? null, account_id: input.accountId ?? null, day: input.day,
    start_date: input.startDate, end_date: input.endDate ?? null,
    autopay: input.autopay ?? false, variable_amount: input.variableAmount ?? false, shared: input.shared ?? false,
    installments_total: input.installmentsTotal ?? null, installments_done: input.installmentsDone ?? 0,
    ...(input.icon ? { icon: input.icon } : {}),
  });
  if (error) throw error;
}

export interface LastTxRow {
  id: string; description: string | null; amount_cents: number; kind: string; date: string;
}

/** Último lançamento avulso (não-transferência) criado por essa pessoa nesta carteira — pro "desfazer". */
export async function lastTransaction(walletId: string, createdBy: string): Promise<LastTxRow | null> {
  const db = admin();
  const { data } = await db.from('transactions')
    .select('id, description, amount_cents, kind, date')
    .eq('wallet_id', walletId).eq('created_by', createdBy).neq('kind', 'transfer')
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return (data as LastTxRow) ?? null;
}

/** Estorna o pagamento de uma fatura: reabre e apaga a transferência. */
export async function unpayInvoice(walletId: string, invoiceId: string): Promise<void> {
  const db = admin();
  const { data: inv } = await db.from('card_invoices').select('id, paid_transaction_id')
    .eq('id', invoiceId).eq('wallet_id', walletId).maybeSingle();
  if (!inv?.paid_transaction_id) return;
  await db.from('card_invoices').update({ status: 'open', paid_transaction_id: null }).eq('id', invoiceId);
  const { data: tx } = await db.from('transactions').select('transfer_peer_id').eq('id', inv.paid_transaction_id).maybeSingle();
  const ids = [inv.paid_transaction_id, tx?.transfer_peer_id].filter(Boolean) as string[];
  await db.from('transactions').delete().in('id', ids);
}
