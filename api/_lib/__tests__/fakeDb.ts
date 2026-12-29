import type { SupabaseClient } from '@supabase/supabase-js';

export type Row = Record<string, unknown>;

/** Supabase em memória — só o que os testes usam. */
export function fakeDb(tables: Record<string, Row[]>) {
  let seq = 0;
  const from = (name: string) => {
    const rows = (tables[name] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'update' | 'delete' | 'insert' = 'select';
    let payload: Row | Row[] = {};
    const run = () => {
      if (op === 'insert') {
        const added = (Array.isArray(payload) ? payload : [payload]).map((r) => ({
          id: `n${seq += 1}`, category_id: null, category_user_at: null, recurrence_id: null, ...r,
        }));
        rows.push(...added);
        return added;
      }
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'update') hit.forEach((r) => Object.assign(r, payload));
      if (op === 'delete') hit.forEach((r) => rows.splice(rows.indexOf(r), 1));
      return hit.map((r) => ({ ...r }));
    };
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      gte: (k: string, v: string) => { filters.push((r) => String(r[k]) >= v); return q; },
      lte: (k: string, v: string) => { filters.push((r) => String(r[k]) <= v); return q; },
      is: (k: string, v: null) => { filters.push((r) => (r[k] ?? null) === v); return q; },
      in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
      not: (k: string) => { filters.push((r) => (r[k] ?? null) !== null); return q; },
      order: () => q,
      insert: (p: Row | Row[]) => { op = 'insert'; payload = p; return q; },
      update: (p: Row) => { op = 'update'; payload = p; return q; },
      delete: () => { op = 'delete'; return q; },
      single: async () => ({ data: run()[0], error: null }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(ok),
    };
    return q;
  };
  return { from } as unknown as SupabaseClient;
}
