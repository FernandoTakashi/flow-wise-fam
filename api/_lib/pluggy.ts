// Cliente mínimo da API da Pluggy (Open Finance), só leitura.
// Uso pessoal (Pluggy Passport, antigo Meu Pluggy): a pessoa conecta o banco na
// Carteira, cria o Acesso via API e cola no app o itemId que aparece lá.
// Docs: https://docs.pluggy.ai — auth em POST /auth, apiKey vale 2h.
import { env } from './env.js';

const BASE = 'https://api.pluggy.ai';
// renova com folga: a apiKey dura 2h, a gente troca depois de 1h50
const KEY_TTL_MS = 110 * 60 * 1000;

/** Credencial de uma aplicação da Pluggy (cada titular tem a sua no plano pessoal). */
export interface PluggyCreds { clientId: string; clientSecret: string }

// apiKey por clientId — cada credencial tem a sua
const cached = new Map<string, { key: string; exp: number }>();

export class PluggyError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'PluggyError'; }
}

/** Credencial do servidor (env) — a de quem configurou o app. */
export function serverCreds(): PluggyCreds | null {
  const clientId = env.pluggyClientId();
  const clientSecret = env.pluggyClientSecret();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function pluggyConfigured(): boolean {
  return serverCreds() != null;
}

async function apiKey(creds: PluggyCreds, force = false): Promise<string> {
  const hit = cached.get(creds.clientId);
  if (!force && hit && Date.now() < hit.exp) return hit.key;
  const res = await fetch(`${BASE}/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: creds.clientId, clientSecret: creds.clientSecret }),
  });
  if (res.status === 401 || res.status === 403 || res.status === 400) {
    throw new PluggyError(400, 'A Pluggy recusou o Client ID/Secret — confira em passport.pluggy.ai → Acesso via API.');
  }
  if (!res.ok) throw new PluggyError(502, `Falha ao autenticar na Pluggy (${res.status}).`);
  const body = (await res.json()) as { apiKey?: string };
  if (!body.apiKey) throw new PluggyError(502, 'Pluggy não devolveu apiKey.');
  cached.set(creds.clientId, { key: body.apiKey, exp: Date.now() + KEY_TTL_MS });
  return body.apiKey;
}

/** Só valida a credencial (POST /auth). */
export async function checkCreds(creds: PluggyCreds): Promise<void> {
  await apiKey(creds, true);
}

async function get<T>(creds: PluggyCreds, path: string): Promise<T> {
  let res = await fetch(`${BASE}${path}`, { headers: { 'X-API-KEY': await apiKey(creds) } });
  // apiKey expirada antes do previsto (ou secret trocado): tenta uma vez com uma nova
  if (res.status === 401 || res.status === 403) {
    res = await fetch(`${BASE}${path}`, { headers: { 'X-API-KEY': await apiKey(creds, true) } });
  }
  if (!res.ok) {
    let detail = res.statusText;
    try { const b = (await res.json()) as { message?: string }; detail = b.message ?? detail; } catch { /* ignora */ }
    throw new PluggyError(res.status === 404 ? 404 : 502, `Pluggy ${res.status}: ${detail}`);
  }
  return res.json() as Promise<T>;
}

// --- tipos (só os campos que a gente usa) ------------------------------------

export interface PluggyItem {
  id: string;
  status: string;            // UPDATED | UPDATING | LOGIN_ERROR | OUTDATED | WAITING_USER_INPUT
  executionStatus?: string;
  lastUpdatedAt?: string | null;
  consentExpiresAt?: string | null;
  connector?: { id: number; name: string };
  error?: { code?: string; message?: string } | null;
}

export interface PluggyAccount {
  id: string;
  itemId: string;
  type: 'BANK' | 'CREDIT';
  subtype?: string;          // CHECKING_ACCOUNT | SAVINGS_ACCOUNT | CREDIT_CARD
  name: string;
  marketingName?: string | null;
  number?: string | null;
  /** conta: saldo; cartão: limite usado */
  balance: number;
  currencyCode?: string;
  creditData?: {
    creditLimit?: number | null;
    availableCreditLimit?: number | null;
    balanceDueDate?: string | null;
    brand?: string | null;     // VISA | MASTERCARD…
    level?: string | null;     // GOLD | PLATINUM | BLACK…
  } | null;
}

export const getItem = (creds: PluggyCreds, itemId: string): Promise<PluggyItem> =>
  get<PluggyItem>(creds, `/items/${encodeURIComponent(itemId)}`);

export async function listAccounts(creds: PluggyCreds, itemId: string): Promise<PluggyAccount[]> {
  const r = await get<{ results?: PluggyAccount[] }>(creds, `/accounts?itemId=${encodeURIComponent(itemId)}`);
  return r.results ?? [];
}

export interface PluggyTransaction {
  id: string;
  accountId: string;
  /** ISO em UTC — converter pra data de São Paulo */
  date: string;
  description: string;
  descriptionRaw?: string | null;
  /** conta: negativo = saída; cartão: positivo = compra, negativo = pagamento/estorno */
  amount: number;
  type: 'DEBIT' | 'CREDIT';
  status: 'POSTED' | 'PENDING';
  category?: string | null;
  categoryId?: string | null;
  operationType?: string | null;
  creditCardMetadata?: {
    installmentNumber?: number | null;
    totalInstallments?: number | null;
    purchaseDate?: string | null;
    billId?: string | null;
    /** YYYY-MM — mês de vencimento da fatura em que cai */
    billForecastDate?: string | null;
  } | null;
}

/** Lista inteira de um endpoint /v2, seguindo o cursor. */
async function listV2<T>(creds: PluggyCreds, base: string, query: string): Promise<T[]> {
  const out: T[] = [];
  let path: string | null = `${base}?${query}`;
  for (let page = 0; path && page < 50; page += 1) {
    const r: { results?: T[]; next?: string | null } = await get(creds, path);
    out.push(...(r.results ?? []));
    // `next` vem pronto (query string) — anexa ao caminho como veio
    if (!r.next) path = null;
    else if (r.next.startsWith('http')) path = new URL(r.next).pathname + new URL(r.next).search;
    else if (r.next.startsWith('/')) path = r.next;
    else path = `${base}${r.next.startsWith('?') ? r.next : `?${r.next}`}`;
  }
  return out;
}

/** Todos os lançamentos da conta desde `dateFrom` (yyyy-mm-dd). */
export const listTransactions = (creds: PluggyCreds, accountId: string, dateFrom: string): Promise<PluggyTransaction[]> =>
  listV2(creds, '/v2/transactions', `accountId=${encodeURIComponent(accountId)}&dateFrom=${dateFrom}`);

/** Fatura já fechada pelo banco (a que está aberta não aparece). */
export interface PluggyBill {
  id: string;
  dueDate: string;
  billClosingDate?: string | null;
  totalAmount?: number | null;
  payments?: { paymentDate?: string | null; amount?: number | null }[] | null;
}

export async function listBills(creds: PluggyCreds, accountId: string): Promise<PluggyBill[]> {
  const r = await get<{ results?: PluggyBill[] }>(creds, `/bills?accountId=${encodeURIComponent(accountId)}`);
  return r.results ?? [];
}

export interface PluggyInvestment {
  id: string;
  name?: string | null;
  type?: string | null;      // FIXED_INCOME | MUTUAL_FUND | EQUITY | ETF | COE | SECURITY | OTHER
  subtype?: string | null;   // CDB, LCI…
  issuer?: string | null;
  /** saldo atual; aplicação resgatada continua na lista, com saldo zero */
  balance?: number | null;
  /** valor aplicado */
  amountOriginal?: number | null;
  rate?: number | null;      // 100 com rateType CDI = 100% do CDI
  rateType?: string | null;
  fixedAnnualRate?: number | null;
  purchaseDate?: string | null;
  dueDate?: string | null;
}

export const listInvestments = (creds: PluggyCreds, itemId: string): Promise<PluggyInvestment[]> =>
  listV2(creds, '/v2/investments', `itemId=${encodeURIComponent(itemId)}`);

export interface PluggyLoan {
  id: string;
  contractAmount?: number | null;
  contractDate?: string | null;
  firstInstallmentDueDate?: string | null;
  /** MONTHLY; cheque especial vem sem periodicidade */
  installmentPeriodicity?: string | null;
  nextInstallmentAmount?: number | null;
  installments?: { totalNumberOfInstallments?: number | null; paidInstallments?: number | null } | null;
}

export async function listLoans(creds: PluggyCreds, itemId: string): Promise<PluggyLoan[]> {
  const r = await get<{ results?: PluggyLoan[] }>(creds, `/loans?itemId=${encodeURIComponent(itemId)}`);
  return r.results ?? [];
}

/** Reais (float da Pluggy) → centavos inteiros. */
export const pluggyCents = (v: number | null | undefined): number | null =>
  v == null || Number.isNaN(v) ? null : Math.round(v * 100);
