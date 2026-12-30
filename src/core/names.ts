// O nome que aparece nas telas: o que a pessoa deu, senão o do banco já legível. O texto do
// banco continua guardado e é ele que reconhece parcela, estorno e lugar.
import { merchantName } from '@/lib/merchant';
import type { Transaction } from '@/types';

type Named = Pick<Transaction, 'description' | 'note' | 'source'>;

/** Só no que veio do banco: no lançamento feito à mão, o nome é a própria descrição. */
export const givenName = (t: Named): string | null => (t.source === 'import' && t.note?.trim()) || null;
export const txName = (t: Named): string => givenName(t) ?? merchantName(t.description);
