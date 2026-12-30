// Open Finance (Pluggy) — empréstimos. As parcelas que faltam viram uma conta fixa, criada
// uma vez só: depois disso ela é da pessoa, que muda ou apaga como quiser.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MoneyMove } from './ownTransfers.js';
import { listLoans, pluggyCents, type PluggyCreds, type PluggyLoan } from './pluggy.js';

const FEW_CENTS = 0.05;
const DEPOSIT_DAYS = 5;
const LOAN_NAME = /empr[eé]st|financ/i;
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 0, maximumFractionDigits: 0 });

/** Data de contrato vem à meia-noite em UTC: vale o dia escrito, sem trocar de fuso. */
const day = (iso: string | null | undefined): string | null => iso?.slice(0, 10) ?? null;

export interface LoanPlan {
  description: string; amount_cents: number; day: number;
  /** 1º dia do mês da próxima parcela */
  start_date: string;
  installments_total: number; installments_done: number;
}

/** A conta fixa de um empréstimo com parcelas mensais a pagar; null no quitado e no cheque especial. Pura. */
export function planLoan(l: PluggyLoan): LoanPlan | null {
  const first = day(l.firstInstallmentDueDate);
  const amount = pluggyCents(l.nextInstallmentAmount) ?? 0;
  const total = l.installments?.totalNumberOfInstallments ?? 0;
  const done = l.installments?.paidInstallments ?? 0;
  if (!first || amount <= 0 || total <= done || l.installmentPeriodicity !== 'MONTHLY') return null;
  const [y, m, d] = first.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1 + done, 1));
  const contract = l.contractAmount ?? 0;
  return {
    description: contract > 0 ? `Empréstimo de ${brl.format(contract).replace(/\s/g, ' ')}` : 'Empréstimo',
    amount_cents: amount, day: d, start_date: next.toISOString().slice(0, 10), installments_total: total, installments_done: done,
  };
}

interface FixoRow { description: string; amount_cents: number; installments_total: number | null; kind: string; active: boolean }

/** A pessoa já tinha cadastrado este empréstimo? */
export const alreadyFixo = (p: LoanPlan, fixos: FixoRow[]): boolean => fixos.some((f) => f.active && f.kind === 'expense'
  && Math.abs(Number(f.amount_cents) - p.amount_cents) <= p.amount_cents * FEW_CENTS
  && (f.installments_total === p.installments_total || LOAN_NAME.test(f.description)));

export async function syncLoans(
  db: SupabaseClient, conn: { id: string; wallet_id: string; external_item_id: string }, creds: PluggyCreds,
): Promise<void> {
  const loans = await listLoans(creds, conn.external_item_id);
  if (loans.length === 0) return;
  // a parcela sai da conta desse banco: sem conta ligada, espera
  const acc = await db.from('bank_accounts').select('account_id').eq('connection_id', conn.id).eq('type', 'BANK').not('account_id', 'is', null).limit(1).maybeSingle();
  if (acc.error) throw acc.error;
  const accountId = acc.data?.account_id as string | undefined;
  if (!accountId) return;

  const known = await db.from('bank_loans').select('external_id').in('external_id', loans.map((l) => l.id));
  if (known.error) throw known.error;
  const seen = new Set((known.data ?? []).map((r) => r.external_id as string));
  for (const l of loans.filter((x) => !seen.has(x.id))) {
    const ins = await db.from('bank_loans').insert({
      external_id: l.id, wallet_id: conn.wallet_id, connection_id: conn.id, contract_cents: pluggyCents(l.contractAmount), contract_date: day(l.contractDate), handled: false,
    });
    if (ins.error && ins.error.code !== '23505') throw ins.error; // outra sincronização chegou antes
  }

  for (const l of loans) {
    const plan = planLoan(l);
    if (!plan) continue;
    // quem marca primeiro cria: duas sincronizações juntas não duplicam a conta fixa
    const claim = await db.from('bank_loans').update({ handled: true }).eq('external_id', l.id).eq('handled', false).select('external_id');
    if (claim.error) throw claim.error;
    if ((claim.data ?? []).length === 0) continue;
    try {
      const fixos = await db.from('recurrences').select('description, amount_cents, installments_total, kind, active').eq('wallet_id', conn.wallet_id);
      if (fixos.error) throw fixos.error;
      if (alreadyFixo(plan, (fixos.data ?? []) as FixoRow[])) continue;
      const ins = await db.from('recurrences').insert({ ...plan, wallet_id: conn.wallet_id, kind: 'expense', account_id: accountId, frequency: 'monthly', active: true });
      if (ins.error) throw ins.error;
    } catch (e) {
      await db.from('bank_loans').update({ handled: false }).eq('external_id', l.id);
      throw e;
    }
  }
}

export interface LoanRef { contractCents: number; contractDate: string; connectionId: string }

/** O dinheiro emprestado que caiu na conta: entra no saldo, mas não é renda. Pura. */
export function loanDeposits(moves: MoneyMove[], loans: LoanRef[], connectionOf: Map<string, string>): Set<string> {
  const used = new Set<string>();
  for (const l of loans) {
    const after = (m: MoneyMove) => (Date.parse(m.date) - Date.parse(l.contractDate)) / 86_400_000;
    const hit = moves.filter((m) => m.incoming && !used.has(m.id) && m.amountCents === l.contractCents
      && connectionOf.get(m.accountId) === l.connectionId && after(m) >= 0 && after(m) <= DEPOSIT_DAYS)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    if (hit) used.add(hit.id);
  }
  return used;
}
