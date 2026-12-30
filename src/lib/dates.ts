// Datas como string ISO 'yyyy-mm-dd'. Sem Date no domínio → sem shift de fuso.

export const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

export const MONTHS_PT_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];

/** Hoje pelo relógio do dispositivo (fallback). Preferir `today` do FinanceContext. */
export const todayISO = (): string => toISO(new Date());

/** Uma data qualquer convertida para o dia-calendário em America/Sao_Paulo ('yyyy-mm-dd'). */
export const spDateISO = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);

export const toISO = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** { y, m (0-11), d }. */
export const isoParts = (iso: string): { y: number; m: number; d: number } => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: (m || 1) - 1, d: d || 1 };
};

/** 'yyyy-mm-dd' → Date à meia-noite LOCAL (não UTC). */
export const parseISO = (iso: string): Date => {
  const { y, m, d } = isoParts(iso);
  return new Date(y, m, d);
};

export const formatDayMonth = (iso: string): string =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' }).format(parseISO(iso));

const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "6 jan" */
export const formatDayMonthShort = (iso: string): string => {
  const { m, d } = isoParts(iso);
  return `${d} ${MONTHS_SHORT[m]}`;
};

export const formatFullDate = (iso: string): string =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(parseISO(iso));

export const addDaysISO = (iso: string, days: number): string => {
  const { y, m, d } = isoParts(iso);
  return toISO(new Date(y, m, d + days));
};

/** Dias de `from` até `to` (negativo = já passou). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86_400_000);

/** "hoje", "amanhã", "ontem", "em 5 dias", "há 3 dias" */
export function relativeDay(iso: string, today: string): string {
  const n = daysBetween(today, iso);
  if (n === 0) return 'hoje';
  if (n === 1) return 'amanhã';
  if (n === -1) return 'ontem';
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`;
}

/** Soma meses preservando o dia (com clamp para meses curtos). */
export const addMonthsISO = (iso: string, months: number): string => {
  const { y, m, d } = isoParts(iso);
  const target = new Date(y, m + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toISO(new Date(target.getFullYear(), target.getMonth(), Math.min(d, lastDay)));
};

/** Dia `day` do mês (m 0-11), com clamp (ex.: dia 31 em fevereiro → 28/29). */
export const dayOfMonthISO = (year: number, month: number, day: number): string => {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return toISO(new Date(year, month, Math.min(day, lastDay)));
};

/** Vencimento de uma recorrência no mês (m 0-11). `day <= 0` → último dia do mês. */
export const recurrenceDueISO = (year: number, month: number, day: number): string =>
  day <= 0 ? toISO(new Date(year, month + 1, 0)) : dayOfMonthISO(year, month, day);

export const isInMonth = (iso: string, month: number, year: number): boolean => {
  const { y, m } = isoParts(iso);
  return m === month && y === year;
};


/**
 * De que mês é a fatura: a que vence até o dia 14 é paga com o dinheiro do mês
 * anterior, então pertence a ele; daí em diante, ao mês em que vence.
 * Devolve quantos meses depois da competência a fatura fecha e vence.
 */
const EARLY_DUE_DAY = 14;
export const invoiceOffsets = (closingDay: number, dueDay: number): { closing: number; due: number } => {
  const due = dueDay <= EARLY_DUE_DAY ? 1 : 0;
  // vence depois do dia de fechar = mesmo mês; senão, fechou no mês anterior
  return { closing: dueDay > closingDay ? due : due - 1, due };
};

/**
 * A qual fatura uma compra pertence. Compras até (inclusive) o dia de fechamento
 * entram na fatura que fecha neste mês; depois dele, na que fecha no próximo.
 * Retorna refMonth 1-12.
 */
export const resolveInvoiceRef = (
  dateISO: string, closingDay: number, dueDay: number,
): { refMonth: number; refYear: number } => {
  const { y, m, d } = isoParts(dateISO);
  const ref = new Date(y, m + (d > closingDay ? 1 : 0) - invoiceOffsets(closingDay, dueDay).closing, 1);
  return { refMonth: ref.getMonth() + 1, refYear: ref.getFullYear() };
};

/** Datas de fechamento e vencimento de uma fatura (refMonth 1-12). */
export const invoiceDates = (
  refMonth: number, refYear: number, closingDay: number, dueDay: number,
): { closingDate: string; dueDate: string } => {
  const offsets = invoiceOffsets(closingDay, dueDay);
  return {
    closingDate: dayOfMonthISO(refYear, refMonth - 1 + offsets.closing, closingDay),
    dueDate: dayOfMonthISO(refYear, refMonth - 1 + offsets.due, dueDay),
  };
};
