// Gastos que ficaram na categoria geral depois que a pessoa criou uma mais específica
// (Transporte → Uber). A leitura diária do banco só volta alguns meses; o resto passa por aqui.
import { merchantName } from '@/lib/merchant';
import type { Transaction } from '@/types';

type Entry = Pick<Transaction, 'id' | 'description' | 'categoryId' | 'categoryChosen' | 'recurrenceId' | 'source'>;
const place = (t: Pick<Entry, 'description'>): string => merchantName(t.description).trim().toLowerCase();

/** O que ainda está na geral e pode sair: do banco, sem escolha da pessoa e sem conta fixa, em lugar que ela nunca decidiu. */
export function separable<T extends Entry>(entries: T[], generalId: string): T[] {
  const decided = new Set(entries.filter((t) => t.categoryChosen).map(place));
  return entries.filter((t) => t.source === 'import' && t.categoryId === generalId && !t.categoryChosen && !t.recurrenceId && !decided.has(place(t)));
}

/** Lançamento → categoria específica que o mesmo lugar já recebeu do banco. Lugar com duas respostas fica de fora. */
export function separateByPlace(entries: Entry[], generalId: string, specificIds: string[]): Map<string, string> {
  const specific = new Set(specificIds);
  const known = new Map<string, string | null>();
  for (const t of entries) {
    if (t.source !== 'import' || !t.categoryId || !specific.has(t.categoryId) || t.categoryChosen || t.recurrenceId) continue;
    const before = known.get(place(t));
    known.set(place(t), before === undefined || before === t.categoryId ? t.categoryId : null);
  }
  return new Map(separable(entries, generalId).flatMap((t) => { const to = known.get(place(t)); return to ? [[t.id, to] as const] : []; }));
}
