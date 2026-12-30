// GET /api/v1/snapshot?wallet=<uuid>
// Retorno único com tudo que a carteira precisa (antes: 9 queries do cliente).
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './_util.js';
import { loadSnapshot } from '../_lib/snapshot.js';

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
    const snapshot = await loadSnapshot(db, walletId);
    if (!snapshot.settings) {
      const ins = await db.from('wallet_settings').insert({ wallet_id: walletId }).select().maybeSingle();
      snapshot.settings = ins.data ?? null;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(snapshot);
  } catch (e) {
    res.status(500).json({ error: 'internal', detail: (e as Error).message });
  }
}
