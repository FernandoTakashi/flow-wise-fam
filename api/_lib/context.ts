// Retrato compacto da carteira para o "cérebro" do bot (Haiku). Só leitura. Os números saem
// do mesmo núcleo do app, então o Telegram nunca responde um valor diferente do da tela.
import {
  accountBalanceCents, advice, available, cards, cashAhead, computeBudget, computeInvoiceView, looseSpending, monthSummary, othersBalances,
  recurrenceOccurrences, spendingAccounts,
} from './core.generated.js';
import { loadFinance, looseTotalText, MES } from './plan.js';
import { formatBRL, isoParts } from './shared.js';

export interface WalletContext {
  hoje: string;
  mesLabel: string;
  contas: { id: string; nome: string; tipo: string; saldo: string }[];
  contasParaLancar: { id: string; nome: string; tipo: string }[];
  categorias: { id: string; nome: string; tipo: string }[];
  resumoMes: {
    entradasRealizadas: string; saidasRealizadas: string; resultado: string;
    aPagar: string; aReceber: string;
  };
  livre: { valor: string; ate: string | null };
  orcamento: {
    renda: string; rendaFixa: string; contasFixas: string; tetoContasFixas: string; diaADia: string; cabeNoDiaADia: string;
    aindaPodeGastar: string; sobraNasContas: string | null; sobraNoOrcamento: string; voltaASobrar: string | null; guardado: string; metaDeGuardar: string;
  };
  gastosPorCategoria: { categoria: string; valor: string }[];
  /** dinheiro de gente de fora que passa pela carteira: não é renda nem gasto daqui */
  dinheiroDosOutros: { pessoa: string; situacao: string }[];
  semCategoriaCerta: string;
  sugestoes: string[];
  fixosAPagar: { recurrenceId: string; descricao: string; valor: string; dia: number; parcela: string | null }[];
  fixosAReceber: { recurrenceId: string; descricao: string; valor: string; dia: number }[];
  faturas: { cartaoId: string; cartao: string; aberto: string; vence: string; status: string }[];
  ultimosLancamentos: { data: string; descricao: string; valor: string; conta: string }[];
}

const FATURA = { open: 'aberta', closed: 'fechada', paid: 'paga' } as const;
const LAST = 8;

export async function buildWalletContext(walletId: string, todayISO: string): Promise<WalletContext> {
  const d = await loadFinance(walletId, todayISO);
  const { y, m } = isoParts(todayISO);
  const month = monthSummary(d, m, y);
  const b = computeBudget(d, m, y);
  const ahead = cashAhead(d);
  const can = available(d, m, y, b)!;
  const open = recurrenceOccurrences(d, m, y).filter((o) => o.status !== 'paid');

  return {
    hoje: todayISO,
    mesLabel: `${MES[m]} de ${y}`,
    contas: spendingAccounts(d).map((a) => ({ id: a.id, nome: a.name, tipo: a.kind, saldo: formatBRL(accountBalanceCents(d, a.id)) })),
    contasParaLancar: d.accounts.filter((a) => !a.archived).map((a) => ({ id: a.id, nome: a.name, tipo: a.kind })),
    categorias: d.categories.filter((c) => !c.archived).map((c) => ({ id: c.id, nome: c.name, tipo: c.kind })),
    resumoMes: {
      entradasRealizadas: formatBRL(month.incomeRealizedCents),
      saidasRealizadas: formatBRL(month.expenseRealizedCents),
      resultado: formatBRL(month.incomeRealizedCents - month.expenseRealizedCents),
      aPagar: formatBRL(month.pendingExpenseCents),
      aReceber: formatBRL(month.pendingIncomeCents),
    },
    livre: { valor: formatBRL(ahead.freeCents), ate: ahead.next?.dateISO ?? null },
    orcamento: {
      renda: formatBRL(b.incomeCents), rendaFixa: formatBRL(b.fixedBaseCents), contasFixas: formatBRL(b.billsCents), tetoContasFixas: formatBRL(b.fixedCapCents),
      diaADia: formatBRL(b.everydayCents), cabeNoDiaADia: formatBRL(b.roomCents), aindaPodeGastar: formatBRL(can.cents), sobraNasContas: can.cashCents === null ? null : formatBRL(can.cashCents), sobraNoOrcamento: formatBRL(b.leftCents), voltaASobrar: can.backISO,
      guardado: formatBRL(b.investedThisMonthCents), metaDeGuardar: formatBRL(b.saveTargetCents),
    },
    gastosPorCategoria: b.rows.filter((r) => r.spentCents > 0).map((r) => ({ categoria: r.name, valor: formatBRL(r.spentCents) })),
    dinheiroDosOutros: othersBalances(d).filter((o) => o.cents !== 0).map((o) => ({
      pessoa: o.person.name, situacao: o.cents > 0 ? `está guardado com a gente: ${formatBRL(o.cents)}` : `deve para a gente: ${formatBRL(-o.cents)}`,
    })),
    semCategoriaCerta: looseTotalText(looseSpending(d, m, y)),
    sugestoes: advice(d, b).map((a) => `${a.title}. ${a.text}`),
    fixosAPagar: open.filter((o) => o.recurrence.kind === 'expense').map((o) => ({
      recurrenceId: o.recurrence.id, descricao: o.recurrence.description, valor: formatBRL(o.amountCents), dia: o.recurrence.day,
      parcela: o.installmentsTotal ? `${o.installmentNo}/${o.installmentsTotal}` : null,
    })),
    fixosAReceber: open.filter((o) => o.recurrence.kind === 'income').map((o) => ({
      recurrenceId: o.recurrence.id, descricao: o.recurrence.description, valor: formatBRL(o.amountCents), dia: o.recurrence.day,
    })),
    faturas: cards(d).map((card) => ({ card, v: computeInvoiceView(d, card.id, m, y) })).filter(({ v }) => v.totalCents > 0)
      .map(({ card, v }) => ({ cartaoId: card.id, cartao: card.name, aberto: formatBRL(v.dueCents), vence: v.dueISO, status: FATURA[v.status] })),
    ultimosLancamentos: d.transactions.filter((t) => t.status === 'cleared' && t.date <= todayISO)
      .sort((a, c) => c.date.localeCompare(a.date)).slice(0, LAST)
      .map((t) => ({
        data: t.date, descricao: t.description || '—',
        valor: (t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : '') + formatBRL(t.amountCents),
        conta: d.accounts.find((a) => a.id === t.accountId)?.name ?? '—',
      })),
  };
}
