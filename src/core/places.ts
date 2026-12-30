// Onde o dinheiro foi, juntando as compras do mesmo lugar, e os gastos que o app não soube
// o que eram: os que caíram em "Outros" (ou em nada) sem ninguém ter escolhido.
import { merchantName } from '@/lib/merchant';
import type { Category, Transaction } from '@/types';
import { givenName, txName } from './names';
import { spendTx } from './spending';
import type { FinanceData, UUID } from './types';

export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "Transferência enviada pelo Pix" não diz pra quem foi: cada uma é um caso
const GENERIC = new Set(('pix transferencia enviado enviada recebido recebida pelo pela pagamento de do da com em para qr code '
  + 'boleto compra debito credito conta automatico efetuado ted doc sem descricao').split(' '));

/** Mesmo lugar ou pessoa, sem ligar pra parcela, número e acento. Null = a descrição não diz quem é. */
export function placeKey(description: string): string | null {
  const key = plain(merchantName(description)).replace(/[^a-z]+/g, ' ').trim();
  return key.split(' ').some((w) => w.length > 2 && !GENERIC.has(w)) ? key : null;
}

export interface PlaceSpend { key: string; name: string; count: number; cents: number; categoryId: UUID | null }

/** Lugares somados, do que mais levou dinheiro pro que menos levou. */
export function topPlaces(list: Transaction[]): PlaceSpend[] {
  const by = new Map<string, PlaceSpend>();
  for (const t of list) {
    // com nome dado pela pessoa, vale o nome: ela separou esta compra das outras do lugar
    const key = placeKey(givenName(t) ?? t.description);
    if (!key) continue;
    const p = by.get(key) ?? { key, name: txName(t), count: 0, cents: 0, categoryId: t.categoryId ?? null };
    // estorno abate o valor, mas não é uma compra a mais
    by.set(key, { ...p, count: p.count + (t.amountCents > 0 ? 1 : 0), cents: p.cents + t.amountCents });
  }
  return [...by.values()].filter((p) => p.cents > 0).sort((a, b) => b.cents - a.cents);
}

const isFallback = (c: Pick<Category, 'name'>): boolean => plain(c.name).trim() === 'outros';

export interface LooseGroup {
  key: string;
  name: string;
  /** os do mês pedido, do mais novo pro mais antigo */
  txs: Transaction[];
  /** estes e os de outros meses no mesmo lugar: a resposta vale pra todos */
  ids: UUID[];
  cents: number;
  /** palpite pelo nome ou pelo que já foi escolhido nesse lugar */
  guess: UUID | null;
}

// o que o nome do lugar costuma dizer; na ordem, a primeira categoria que existir na carteira
const HINTS: [RegExp, string[]][] = [
  [/barb|cabel|salao|beaut|beleza|estetic|unha|nail|hair|perfum|cosmet/, ['Beleza', 'Cuidados pessoais', 'Saúde']],
  [/farm|drog|medic|clinic|hospital|odonto|dentist|laborat|psic/, ['Saúde']],
  [/mercad|hortifr|sacolao|acougue|atacad|feira/, ['Mercado', 'Alimentação']],
  [/restaur|lanch|pizz|burg|padar|confeit|cafe|bar\b|food|sushi|acai|sorvet|churras|delivery|doceria/, ['Restaurante', 'Alimentação']],
  [/posto|combust|gasolin/, ['Combustível', 'Transporte']],
  [/estacion|\bpark/, ['Estacionamento', 'Transporte']],
  [/uber|taxi/, ['Uber', 'Transporte']],
  [/pedagio|onibus|metro\b|auto ?pec|oficina/, ['Transporte']],
  [/loteria|cinema|ingress|teatro|show|game|steam|parque|\bclube|buteco|festa/, ['Lazer']],
  [/escola|curso|faculd|livrar|papelar/, ['Educação']],
  [/present|flori/, ['Presentes']],
  [/roupa|calcad|moda|modas|tenis|vestu/, ['Vestuário', 'Roupas']],
  [/hotel|pousada|airbnb|viage|aere/, ['Viagem', 'Lazer']],
  [/condomin|imobil|energia|\bluz\b|\bagua\b|internet|material de constr|constru/, ['Moradia', 'Casa']],
  [/loja|magaz|shop|store|bazar|variedad|utilid/, ['Compras']],
];

/** menos que isso não vale a pergunta */
const MIN_LOOSE_CENTS = 1000;

/** Gastos do mês que o app não reconheceu, agrupados por lugar e do maior pro menor. */
export function looseSpending(d: FinanceData, month: number, year: number): LooseGroup[] {
  const fallback = new Set(d.categories.filter((c) => c.kind === 'expense' && isFallback(c)).map((c) => c.id));
  const known = (t: Transaction) => !!t.categoryId && !fallback.has(t.categoryId);
  const locked = new Set(d.periodLocks.map((l) => `${l.refYear}-${l.refMonth}`));
  const spend = spendTx(d.transactions, d.accounts).filter((t) => t.kind === 'expense' && t.amountCents > 0);
  const loose = spend.filter((t) => !known(t) && (t.refundedCents ?? 0) < t.amountCents && !t.categoryChosen && !t.recurrenceId && !locked.has(`${t.refYear}-${t.refMonth}`));

  const chosen = new Map<string, UUID>();
  for (const t of [...spend].sort((a, b) => a.date.localeCompare(b.date))) {
    const key = known(t) && placeKey(t.description);
    if (key) chosen.set(key, t.categoryId!);
  }
  const guessFor = (key: string | null): UUID | null => {
    if (!key) return null;
    const names = HINTS.find(([re]) => re.test(key))?.[1] ?? [];
    const byName = names.map((n) => d.categories.find((c) => c.kind === 'expense' && !c.archived && plain(c.name) === plain(n))?.id).find(Boolean);
    return chosen.get(key) ?? byName ?? null;
  };

  const groups = new Map<string, LooseGroup>();
  for (const t of loose) {
    const place = placeKey(t.description);
    const key = place ?? t.id;
    const g = groups.get(key) ?? { key, name: txName(t), txs: [], ids: [], cents: 0, guess: guessFor(place) };
    g.ids.push(t.id);
    if (t.refMonth === month + 1 && t.refYear === year) { g.txs.push(t); g.cents += t.amountCents; }
    groups.set(key, g);
  }
  return [...groups.values()].filter((g) => g.cents >= MIN_LOOSE_CENTS)
    .map((g) => ({ ...g, txs: [...g.txs].sort((a, b) => b.date.localeCompare(a.date)) }))
    .sort((a, b) => b.cents - a.cents || a.key.localeCompare(b.key));
}

export const looseCents = (list: LooseGroup[]): number => list.reduce((s, g) => s + g.cents, 0);

/** Categorias pra escolher: o palpite na frente, depois as mais usadas; "Outros" fecha a lista. */
export function categoriesFor(d: Pick<FinanceData, 'categories' | 'transactions'>, guess: UUID | null): Category[] {
  const uses = new Map<string, number>();
  for (const t of d.transactions) if (t.kind === 'expense' && t.categoryId) uses.set(t.categoryId, (uses.get(t.categoryId) ?? 0) + 1);
  const rank = (c: Category) => (c.id === guess ? -1 : isFallback(c) ? 1 : 0);
  return d.categories.filter((c) => c.kind === 'expense' && !c.archived)
    .sort((a, b) => rank(a) - rank(b) || (uses.get(b.id) ?? 0) - (uses.get(a.id) ?? 0) || a.name.localeCompare(b.name));
}
