// Open Finance (Pluggy) — aplicações ativas de cada conexão. O banco é a fonte
// da verdade: cada leitura substitui a anterior, e o que foi resgatado sai.
import type { SupabaseClient } from '@supabase/supabase-js';
import { listInvestments, pluggyCents, type PluggyCreds, type PluggyInvestment } from './pluggy.js';
import { spDateISO } from './shared.js';

const day = (iso: string | null | undefined): string | null => (iso ? spDateISO(new Date(iso)) : null);

/** Linha de bank_investments, ou null quando já foi toda resgatada. Pura. */
export function mapPluggyInvestment(p: PluggyInvestment) {
  const balance = pluggyCents(p.balance) ?? 0;
  if (balance <= 0) return null;
  const applied = pluggyCents(p.amountOriginal);
  return {
    external_id: p.id,
    name: (p.name ?? '').trim() || p.subtype || 'Aplicação',
    type: p.type ?? null,
    subtype: p.subtype ?? null,
    issuer: p.issuer ?? null,
    balance_cents: balance,
    // zero com saldo na conta = o banco não informou, não "aplicou nada"
    applied_cents: applied && applied > 0 ? applied : null,
    rate: p.rate ?? null,
    rate_type: p.rateType ?? null,
    fixed_annual_rate: p.fixedAnnualRate ?? null,
    purchase_date: day(p.purchaseDate),
    due_date: day(p.dueDate),
  };
}

export async function syncInvestments(
  db: SupabaseClient, conn: { id: string; wallet_id: string; external_item_id: string }, creds: PluggyCreds,
): Promise<void> {
  const active = (await listInvestments(creds, conn.external_item_id))
    .map(mapPluggyInvestment).filter((r): r is NonNullable<typeof r> => r != null);
  const now = new Date().toISOString();
  if (active.length > 0) {
    const ups = await db.from('bank_investments').upsert(
      active.map((r) => ({ ...r, wallet_id: conn.wallet_id, connection_id: conn.id, refreshed_at: now })),
      { onConflict: 'external_id' },
    );
    if (ups.error) throw ups.error;
  }
  const del = await db.from('bank_investments').delete().eq('connection_id', conn.id).lt('refreshed_at', now);
  if (del.error) throw del.error;
}
