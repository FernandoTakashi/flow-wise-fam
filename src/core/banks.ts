// Identidade visual/nominal das contas ligadas ao banco. O banco manda nomes como
// "gold" ou "Nu Pagamentos S.A."; aqui viram "Nubank Gold" e "Nubank".
import type { Account, BankLink } from '@/types';

export type BankKey = 'itau' | 'nubank' | 'bradesco' | 'santander' | 'bb' | 'caixa' | 'inter' | 'c6' | 'outro';

export const BANK_NAME: Record<BankKey, string> = {
  itau: 'Itaú', nubank: 'Nubank', bradesco: 'Bradesco', santander: 'Santander', bb: 'Banco do Brasil',
  caixa: 'Caixa', inter: 'Inter', c6: 'C6 Bank', outro: 'Conta',
};

const PATTERNS: [BankKey, RegExp][] = [
  ['itau', /\bita[uú]\b/i],
  ['nubank', /\bnu\s*(bank|pagamentos|financeira)\b/i],
  ['bradesco', /bradesco/i],
  ['santander', /santander/i],
  ['bb', /banco do brasil/i],
  ['caixa', /caixa econ[oô]mica/i],
  ['inter', /\b(banco )?inter\b/i],
  ['c6', /\bc6\b/i],
];

export const bankFromText = (text: string): BankKey =>
  PATTERNS.find(([, re]) => re.test(text))?.[0] ?? 'outro';

interface BankRow extends BankLink { connectionId: string; accountId: string | null; bankName: string }

/**
 * Liga cada conta da carteira ao que o banco informou. O banco é da conexão: um
 * cartão que só se chama "gold" herda o nome da conta corrente ao lado dele.
 */
export function attachBanks(accounts: Account[], rows: Omit<BankRow, 'bank'>[]): Account[] {
  const bankOf = new Map<string, BankKey>();
  for (const id of new Set(rows.map((r) => r.connectionId))) {
    bankOf.set(id, bankFromText(rows.filter((r) => r.connectionId === id).map((r) => r.bankName).join(' | ')));
  }
  return accounts.map((a) => {
    const r = rows.find((x) => x.accountId === a.id);
    if (!r) return a;
    const { connectionId, accountId: _a, bankName, ...link } = r;
    const own = bankFromText(bankName);
    return { ...a, bank: { ...link, bank: own !== 'outro' ? own : bankOf.get(connectionId) ?? 'outro' } };
  });
}

const LEVEL: Record<string, string> = {
  BLACK: 'Black', PLATINUM: 'Platinum', GOLD: 'Gold', SIGNATURE: 'Signature', INFINITE: 'Infinite',
  INTERNACIONAL: 'Internacional', NACIONAL: 'Nacional', STANDARD: 'Standard', CLASSIC: 'Classic', GRAFITE: 'Grafite',
};

export const bankKey = (a: Account): BankKey => (a.bank?.bank as BankKey | undefined) ?? bankFromText(a.name);

/** Nome pra mostrar: cartão ligado ao banco vira "Banco + categoria"; o resto fica como a pessoa chamou. */
export function accountLabel(a: Account): string {
  const level = LEVEL[(a.bank?.level ?? '').toUpperCase()];
  if (a.kind !== 'card' || !level || bankKey(a) === 'outro') return a.name;
  return `${BANK_NAME[bankKey(a)]} ${level}`;
}
