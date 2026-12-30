// Os gastos do carro separados: o que falta criar pra sair de Transporte.
import type { Category } from '@/types';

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
