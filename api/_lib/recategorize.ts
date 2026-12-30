// Depois de criar as categorias do carro: o que é mais antigo que a releitura diária também sai de
// Transporte. Só troca a categoria; não cria, não apaga e não mexe em mais nada do lançamento.
import type { SupabaseClient } from '@supabase/supabase-js';
import { autoCategory, specificOf, type CategoryRef } from './bankCategories.js';
import { separable, separateByPlace } from './core.generated.js';
import { listTransactions } from './pluggy.js';
import { credsForConnection } from './pluggyCreds.js';
import { selectAll } from './selectAll.js';

const IDS_PER_CALL = 100;
interface Row {
  id: string; external_id: string | null; account_id: string; kind: string; description: string; date: string;
  category_id: string | null; category_user_at: string | null; recurrence_id: string | null; ref_month: number; ref_year: number;
}

export async function separateOlder(db: SupabaseClient, walletId: string): Promise<{ moved: number }> {
  const [cats, locks, links] = await Promise.all([
    db.from('categories').select('id, name, kind').eq('wallet_id', walletId).eq('archived', false),
    db.from('period_locks').select('ref_month, ref_year').eq('wallet_id', walletId),
    db.from('bank_accounts').select('account_id, external_account_id, bank_connections(credential_id)').eq('wallet_id', walletId).not('account_id', 'is', null),
  ]);
  for (const r of [cats, locks, links]) if (r.error) throw r.error;
  const categories = (cats.data ?? []) as CategoryRef[];
  const { generalId, specificIds } = specificOf('Transporte', categories);
  if (!generalId || specificIds.length === 0) return { moved: 0 };

  const rows = await selectAll<Row>((from, to) => db.from('transactions')
    .select('id, external_id, account_id, kind, description, date, category_id, category_user_at, recurrence_id, ref_month, ref_year')
    .eq('wallet_id', walletId).eq('source', 'import').in('category_id', [generalId, ...specificIds]).order('id').range(from, to));
  const locked = new Set((locks.data ?? []).map((l) => `${l.ref_year}-${l.ref_month}`));
  const entries = rows.map((r) => ({
    id: r.id, description: r.description, source: 'import' as const, categoryId: r.category_id ?? undefined,
    categoryChosen: !!r.category_user_at, recurrenceId: r.recurrence_id ?? undefined, row: r,
  }));
  const open = separable(entries, generalId).filter((t) => !locked.has(`${t.row.ref_year}-${t.row.ref_month}`));
  if (open.length === 0) return { moved: 0 };

  // o código do banco decide; onde ele não responde ou já não guarda, vale o que o mesmo lugar recebeu
  const target = separateByPlace(entries, generalId, specificIds);
  const specific = new Set(specificIds);
  await Promise.all((links.data ?? []).map(async (l) => {
    const mine = open.filter((t) => t.row.account_id === l.account_id && t.row.external_id);
    if (mine.length === 0) return;
    try {
      const oldest = mine.reduce((o, t) => (t.row.date < o ? t.row.date : o), mine[0].row.date);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const creds = await credsForConnection(db, (l as any).bank_connections?.credential_id ?? null);
      const code = new Map((await listTransactions(creds, l.external_account_id as string, oldest)).map((p) => [p.id, p.categoryId]));
      for (const t of mine) {
        const c = code.get(t.row.external_id!);
        if (!c) continue;
        const to = autoCategory(c, t.description, 'expense', categories);
        if (to && specific.has(to)) target.set(t.id, to);
      }
    } catch (e) { console.warn('[separar] banco não respondeu:', (e as Error).message); }
  }));

  const byCategory = new Map<string, string[]>();
  for (const t of open) {
    const to = target.get(t.id);
    if (to) byCategory.set(to, [...(byCategory.get(to) ?? []), t.id]);
  }
  let moved = 0;
  for (const [categoryId, ids] of byCategory) {
    for (let i = 0; i < ids.length; i += IDS_PER_CALL) {
      const part = ids.slice(i, i + IDS_PER_CALL);
      // de novo aqui: se a pessoa escolheu enquanto o banco respondia, vale a escolha dela
      const { error } = await db.from('transactions').update({ category_id: categoryId }).in('id', part).eq('category_id', generalId).is('category_user_at', null);
      if (error) throw error;
      moved += part.length;
    }
  }
  return { moved };
}
