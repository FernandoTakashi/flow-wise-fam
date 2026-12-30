// Quando uma categoria mais específica nasce ("Estacionamento", "Financiamento do carro"), as
// contas fixas dela saem da geral. As compras saem sozinhas na próxima leitura do banco.
import { admin } from './supabaseAdmin.js';
import { normalizeDesc } from './text.js';

const GENERAL = 'TRANSPORTE';
const IDS_PER_CALL = 100;
/** nome da categoria → como as contas fixas dela costumam se chamar */
const BILLS: [category: RegExp, bill: RegExp][] = [
  [/^ESTACIONAMENTO/, /\b(ESTACION|GARAGE|VAGA\b)/],
  [/^(COMBUSTIVE|GASOLINA)/, /\b(COMBUST|GASOLIN|ETANOL)/],
  [/^FINANCIAMENTO (DO )?(CARRO|VEICULO|MOTO)/, /\b(FINANC|CONSORC|PARCELA)\w* .*\b(CARRO|VEICULO|MOTO|AUTO)/],
];

/** As contas fixas dessa categoria nova, entre as que ainda estão na geral. */
export function billsFor(category: string, bills: { id: string; description: string }[]): string[] {
  const re = BILLS.find(([c]) => c.test(normalizeDesc(category)))?.[1];
  return re ? bills.filter((b) => re.test(normalizeDesc(b.description))).map((b) => b.id) : [];
}

/** O que o banco já registrou de uma conta fixa acompanha a categoria dela. Escolha feita à mão e mês fechado ficam. */
export async function moveLinked(walletId: string, recurrenceIds: string[], categoryId: string | null): Promise<void> {
  if (recurrenceIds.length === 0) return;
  const db = admin();
  const [linked, locks] = await Promise.all([
    db.from('transactions').select('id, ref_month, ref_year').eq('wallet_id', walletId).eq('source', 'import')
      .in('recurrence_id', recurrenceIds).is('category_user_at', null),
    db.from('period_locks').select('ref_month, ref_year').eq('wallet_id', walletId),
  ]);
  for (const r of [linked, locks]) if (r.error) throw r.error;
  const locked = new Set((locks.data ?? []).map((l) => `${l.ref_year}-${l.ref_month}`));
  const ids = (linked.data ?? []).filter((t) => !locked.has(`${t.ref_year}-${t.ref_month}`)).map((t) => t.id as string);
  for (let i = 0; i < ids.length; i += IDS_PER_CALL) {
    const { error } = await db.from('transactions').update({ category_id: categoryId }).in('id', ids.slice(i, i + IDS_PER_CALL));
    if (error) throw error;
  }
}

/** Depois de criar uma categoria de gasto: traz as contas fixas que são dela. */
export async function adoptBills(walletId: string, categoryId: string, name: string): Promise<void> {
  if (!BILLS.some(([c]) => c.test(normalizeDesc(name)))) return;
  const db = admin();
  const [cats, recs] = await Promise.all([
    db.from('categories').select('id, name').eq('wallet_id', walletId).eq('kind', 'expense'),
    db.from('recurrences').select('id, description, category_id').eq('wallet_id', walletId).eq('kind', 'expense'),
  ]);
  for (const r of [cats, recs]) if (r.error) throw r.error;
  const general = new Set((cats.data ?? []).filter((c) => normalizeDesc(c.name) === GENERAL).map((c) => c.id as string));
  const ids = billsFor(name, (recs.data ?? []).filter((r) => !r.category_id || general.has(r.category_id)) as { id: string; description: string }[]);
  if (ids.length === 0) return;
  const { error } = await db.from('recurrences').update({ category_id: categoryId }).in('id', ids);
  if (error) throw error;
  await moveLinked(walletId, ids, categoryId);
}
