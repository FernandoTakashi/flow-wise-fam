// Tudo que os cálculos da carteira precisam, numa leitura só. Usado pela tela (GET
// /api/v1/snapshot) e pelo Telegram, pra os dois partirem dos mesmos números.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SnapshotRows } from './core.generated.js';
import { selectAll } from './selectAll.js';

// só o que se usa: a resposta da Vercel tem limite de tamanho
const TX_COLUMNS = 'id, wallet_id, account_id, kind, amount_cents, date, ref_month, ref_year, status, description, category_id, category_user_at, member_id, card_invoice_id, recurrence_id, occ_month, occ_year, recurrence_unlinked_at, installment_group, installment_no, installment_of, other_person_id, other_cents, transfer_peer_id, transfer_credit, invest_move, budget_group, note, shared, created_by, source, transaction_splits(*)';

export async function loadSnapshot(db: SupabaseClient, walletId: string): Promise<SnapshotRows & { warnings: string[] }> {
  const [members, accounts, categories, categoryBudgets, recurrences, invoices, transactions, investments, bankAccounts, settings, locks, otherPeople] =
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
      db.from('other_people').select('*').eq('wallet_id', walletId).order('created_at'),
    ]);
  for (const r of [members, accounts, categories, categoryBudgets, recurrences, invoices, investments, bankAccounts, otherPeople]) {
    if (r.error) throw r.error;
  }
  return {
    members: members.data ?? [],
    accounts: accounts.data ?? [],
    categories: categories.data ?? [],
    categoryBudgets: categoryBudgets.data ?? [],
    recurrences: recurrences.data ?? [],
    invoices: invoices.data ?? [],
    transactions,
    investments: investments.data ?? [],
    bankAccounts: bankAccounts.data ?? [],
    otherPeople: otherPeople.data ?? [],
    settings: settings.data,
    periodLocks: locks.data ?? [],
    warnings: locks.error ? [`period_locks: ${locks.error.message}`] : [],
  };
}
