// Retrato compacto da carteira para o "cérebro" do bot (Haiku). Só leitura. Os números saem
// do mesmo núcleo do app, então o Telegram nunca responde um valor diferente do da tela.
import {
  accountBalanceCents, accountLabel, advice, aheadEntries, available, BANK_NAME, bankKey, cards, cashAhead, computeBudget, computeInvoiceView, isOnce, looseSpending,
  monthSummary, openDebts, othersBalances, projection, recurrenceOccurrences, spendingAccounts, txName,
  type CoreAccount, type FinanceData, type OtherBalance,
} from './core.generated.js';
import { looseTotalText, MES } from './plan.js';
import { formatBRL, isoParts } from './shared.js';

const FATURA = { open: 'aberta', closed: 'fechada', paid: 'paga' } as const;
/** quantos meses adiante o bot enxerga */
const AHEAD = 4;

/** a leitura do banco no horário daqui, "30/12 00:05" */
const when = (iso: string): string => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)).replace(', ', ' ');
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

/** "Nubank de Ana", "Itaú Black": o nome da conta como aparece no app. */
export function accountTitle(d: FinanceData, a: CoreAccount): string {
  const bank = bankKey(a);
  if (a.kind === 'card' || !a.bank || bank === 'outro') return accountLabel(a);
  const owner = d.members.find((m) => m.userId === a.bank!.ownerId)?.profile?.name;
  return owner ? `${BANK_NAME[bank]} de ${firstName(owner)}` : BANK_NAME[bank];
}

/** Nome → item. O modelo escolhe pelo nome; dois iguais ganham número pra não se confundirem. */
export function byLabel<T>(list: T[], label: (x: T) => string): Map<string, T> {
  const out = new Map<string, T>();
  for (const x of list) {
    const name = label(x).trim() || 'Sem nome';
    let unique = name;
    for (let n = 2; out.has(unique); n += 1) unique = `${name} (${n})`;
    out.set(unique, x);
  }
  return out;
}

/** O que pode ser citado numa pergunta. */
export function labelsOf(d: FinanceData) {
  const { y, m } = isoParts(d.today);
  return {
    accounts: byLabel(d.accounts.filter((a) => !a.archived), (a) => accountTitle(d, a)),
    categories: byLabel(d.categories.filter((c) => !c.archived), (c) => c.name),
    members: byLabel(d.members, (p) => firstName(p.profile?.name ?? '')),
    fixos: byLabel(recurrenceOccurrences(d, m, y).filter((o) => !isOnce(o.recurrence)), (o) => o.recurrence.description),
  };
}
export type Labels = ReturnType<typeof labelsOf>;

const debtName = ({ entry }: ReturnType<typeof openDebts>[number]): string => (entry.view ? `fatura de ${MES[entry.view.refMonth - 1]}`
  : entry.tx ? txName(entry.tx) : 'saldo anterior');
const otherOf = (o: OtherBalance) => ({
  pessoa: o.person.name,
  situacao: o.cents > 0 ? `está guardado com a gente: ${formatBRL(o.cents)}` : `deve para a gente: ${formatBRL(-o.cents)}`,
  ...(o.cents < 0 ? { faltaPagar: openDebts(o).map((x) => `${debtName(x)}: ${formatBRL(x.leftCents)}`) } : {}),
});

export function buildWalletContext(d: FinanceData, labels: Labels) {
  const { y, m } = isoParts(d.today);
  const month = monthSummary(d, m, y);
  const b = computeBudget(d, m, y);
  const ahead = cashAhead(d);
  const can = available(d, m, y, b)!;
  const nameOf = new Map([...labels.accounts].map(([name, a]) => [a.id, name]));
  const next = new Date(y, m + 1, 1);
  const invoices = cards(d).flatMap((card) => [computeInvoiceView(d, card.id, m, y), computeInvoiceView(d, card.id, next.getMonth(), next.getFullYear())]
    .filter((v) => v.totalCents > 0).map((v) => ({
      cartao: nameOf.get(card.id) ?? card.name, mes: MES[v.refMonth - 1], total: formatBRL(v.totalCents), faltaPagar: formatBRL(v.dueCents), vence: v.dueISO, situacao: FATURA[v.status],
    })));
  const first = d.transactions.reduce((min, t) => (t.date < min ? t.date : min), d.today);

  return {
    hoje: d.today,
    diaDaSemana: new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${d.today}T12:00:00Z`)),
    mesAtual: `${MES[m]} de ${y}`,
    lancamentosDesde: first,
    contas: spendingAccounts(d).map((a) => ({ nome: nameOf.get(a.id) ?? a.name, saldo: formatBRL(accountBalanceCents(d, a.id)), lidaDoBancoEm: a.bank?.syncedAt ? when(a.bank.syncedAt) : null })),
    resumoMes: {
      entradasRealizadas: formatBRL(month.incomeRealizedCents),
      saidasRealizadas: formatBRL(month.expenseRealizedCents),
      aPagar: formatBRL(month.pendingExpenseCents),
      aReceber: formatBRL(month.pendingIncomeCents),
    },
    livre: { valor: formatBRL(ahead.freeCents), ate: ahead.next?.dateISO ?? null },
    orcamento: {
      renda: formatBRL(b.incomeCents), rendaFixa: formatBRL(b.fixedBaseCents), contasFixas: formatBRL(b.billsCents), tetoContasFixas: formatBRL(b.fixedCapCents),
      diaADia: formatBRL(b.everydayCents), cabeNoDiaADia: formatBRL(b.roomCents), aindaPodeGastar: formatBRL(can.cents),
      sobraNasContas: can.cashCents === null ? null : formatBRL(can.cashCents), sobraNoOrcamento: formatBRL(b.leftCents), voltaASobrar: can.backISO,
      guardado: formatBRL(b.investedThisMonthCents), metaDeGuardar: formatBRL(b.saveTargetCents),
    },
    proximosMeses: projection(d, AHEAD).slice(1).map((p) => ({
      mes: `${MES[p.month]} de ${p.year}`, entra: formatBRL(p.incomeCents), sai: formatBRL(p.expenseCents), ficaNasContas: formatBRL(p.cashCents),
    })),
    dinheiroDosOutros: othersBalances(d).filter((o) => o.cents !== 0).map(otherOf),
    semCategoriaCerta: looseTotalText(looseSpending(d, m, y)),
    sugestoes: advice(d, b).map((a) => `${a.title}. ${a.text}`),
    contasFixasDoMes: [...labels.fixos].map(([nome, o]) => ({
      nome, tipo: o.recurrence.kind === 'income' ? 'entrada' : 'saída', valor: formatBRL(o.amountCents), dia: o.recurrence.day || 'último dia do mês',
      situacao: o.status === 'paid' ? 'já aconteceu' : 'em aberto', parcela: o.installmentsTotal ? `${o.installmentNo} de ${o.installmentsTotal}` : null,
    })),
    faturas: invoices,
    gastosLancadosAntesDoBanco: aheadEntries(d).map((r) => ({ nome: r.description, valor: formatBRL(r.amountCents), dia: r.startDate, conta: nameOf.get(r.accountId ?? '') ?? null })),
  };
}
export type WalletContext = ReturnType<typeof buildWalletContext>;
