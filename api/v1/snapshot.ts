// GET /api/v1/snapshot?wallet=<uuid>
// Retorno único com tudo que a carteira precisa (antes: 9 queries do cliente).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './_util.js';
import { selectAll } from '../_lib/selectAll.js';

// só o que a tela usa: a resposta da Vercel tem limite de tamanho
const TX_COLUMNS = 'id, wallet_id, account_id, kind, amount_cents, date, ref_month, ref_year, status, description, category_id, member_id, card_invoice_id, recurrence_id, occ_month, occ_year, recurrence_unlinked_at, installment_group, installment_no, installment_of, transfer_peer_id, transfer_credit, invest_move, budget_group, note, shared, created_by, source, transaction_splits(*)';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }

  const auth = await requireUser(req.headers.authorization, res);
  if (!auth) return;
  const { db, user } = auth;

  const walletId = typeof req.query.wallet === 'string' ? req.query.wallet : '';
  if (!walletId) { res.status(400).json({ error: 'missing_wallet' }); return; }

  const { data: membership, error: memErr } = await db
    .from('wallet_members').select('role')
    .eq('wallet_id', walletId).eq('user_id', user.id).maybeSingle();
  if (memErr) { res.status(500).json({ error: 'db_error', detail: memErr.message }); return; }
  if (!membership) { res.status(403).json({ error: 'not_a_member' }); return; }

  try {
    const [members, accounts, categories, categoryBudgets, recurrences, invoices, transactions, investments, bankAccounts, settingsRes, locks] =
      await Promise.all([
        db.from('wallet_members').select('wallet_id, user_id, role, profiles(id, name, email)').eq('wallet_id', walletId),
        db.from('accounts').select('*').eq('wallet_id', walletId).order('created_at'),
        db.from('categories').select('*').eq('wallet_id', walletId).order('name'),
        db.from('category_budgets').select('*').eq('wallet_id', walletId),
        db.from('recurrences').select('*').eq('wallet_id', walletId).order('day'),
        db.from('card_invoices').select('*').eq('wallet_id', walletId),
        selectAll((from, to) => db.from('transactions').select(TX_COLUMNS).eq('wallet_id', walletId)
          .order('date', { ascending: false }).order('created_at', { ascending: true }).order('id').range(from, to)),
        db.from('bank_investments').select('*, bank_connections(created_by)').eq('wallet_id', walletId).order('balance_cents', { ascending: false }),
        db.from('bank_accounts').select('*, bank_connections(created_by, last_synced_at)').eq('wallet_id', walletId),
        db.from('wallet_settings').select('*').eq('wallet_id', walletId).maybeSingle(),
        db.from('period_locks').select('*').eq('wallet_id', walletId),
      ]);

    for (const r of [members, accounts, categories, categoryBudgets, recurrences, invoices, investments, bankAccounts]) {
      if (r.error) { res.status(500).json({ error: 'db_error', detail: r.error.message }); return; }
    }

    let settings = settingsRes.data;
    if (!settings) {
      const ins = await db.from('wallet_settings').insert({ wallet_id: walletId }).select().maybeSingle();
      settings = ins.data ?? null;
    }

    const warnings: string[] = [];
    if (locks.error) warnings.push(`period_locks: ${locks.error.message}`);

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      members: members.data ?? [],
      accounts: accounts.data ?? [],
      categories: categories.data ?? [],
      categoryBudgets: categoryBudgets.data ?? [],
      recurrences: recurrences.data ?? [],
      invoices: invoices.data ?? [],
      transactions,
      investments: investments.data ?? [],
      bankAccounts: bankAccounts.data ?? [],
      settings,
      periodLocks: locks.data ?? [],
      warnings,
    });
  } catch (e) {
    res.status(500).json({ error: 'internal', detail: (e as Error).message });
  }
}
