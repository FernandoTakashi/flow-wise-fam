// Os gastos do carro separados: o que falta criar pra sair de Transporte.
import { separateByPlace } from '@/core';
import type { Category, Transaction } from '@/types';

const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const PARTS: [name: string, known: RegExp][] = [
  ['Combustível', /^(combustive(l|is)|gasolina)$/],
  ['Estacionamento', /^estacionamentos?$/],
  ['Uber', /^(uber.*|taxi)$/],
  ['Financiamento do carro', /^financiamento/],
];

/** Só faz sentido pra quem tem tudo junto em Transporte. */
export function missingCarCategories(categories: Pick<Category, 'name' | 'kind' | 'archived'>[]): string[] {
  const expense = categories.filter((c) => c.kind === 'expense');
  // a que a pessoa excluiu também conta: não oferece de novo
  const names = expense.map((c) => plain(c.name));
  return expense.some((c) => !c.archived && plain(c.name) === 'transporte') ? PARTS.filter(([, known]) => !names.some((n) => known.test(n))).map(([name]) => name) : [];
}

/** Quantos gastos antigos ainda estão em Transporte, mas são de um lugar que o banco já pôs numa categoria do carro. */
export function olderCarSpending(categories: Pick<Category, 'id' | 'name' | 'kind' | 'archived'>[], transactions: Transaction[], isLocked: (month0: number, year: number) => boolean): number {
  const active = categories.filter((c) => c.kind === 'expense' && !c.archived);
  const general = active.find((c) => plain(c.name) === 'transporte');
  const car = active.filter((c) => PARTS.some(([, known]) => known.test(plain(c.name))));
  if (!general || car.length === 0) return 0;
  const moves = separateByPlace(transactions, general.id, car.map((c) => c.id));
  return transactions.filter((t) => moves.has(t.id) && !isLocked(t.refMonth - 1, t.refYear)).length;
}
