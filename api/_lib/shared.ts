// Cópia enxuta dos helpers puros de src/lib/dates.ts e src/lib/money.ts.
// Vendorizado aqui porque as Vercel Functions transpilam por arquivo (sem
// bundle) e importar de fora de api/ é frágil. Mantenha em sincronia com
// os originais se a lógica de datas/dinheiro mudar.

// ---- datas (ISO 'yyyy-mm-dd', sem Date no domínio) ----
export const toISO = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const isoParts = (iso: string): { y: number; m: number; d: number } => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: (m || 1) - 1, d: d || 1 };
};

/** Uma data qualquer → dia-calendário em America/Sao_Paulo. */
export const spDateISO = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);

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

/** A qual fatura uma compra pertence, dada a data e o dia de fechamento. refMonth 1-12. */
export const resolveInvoiceRef = (
  dateISO: string, closingDay: number, dueDay: number,
): { refMonth: number; refYear: number } => {
  const { y, m, d } = isoParts(dateISO);
  const ref = new Date(y, m + (d > closingDay ? 1 : 0) - invoiceOffsets(closingDay, dueDay).closing, 1);
  return { refMonth: ref.getMonth() + 1, refYear: ref.getFullYear() };
};

/** A Pluggy informa o mês do VENCIMENTO da fatura; aqui vira a competência do app. */
export function invoiceRefFromDueMonth(
  dueMonth: number, dueYear: number, closingDay: number, dueDay: number,
): { refMonth: number; refYear: number } {
  const ref = new Date(dueYear, dueMonth - 1 - invoiceOffsets(closingDay, dueDay).due, 1);
  return { refMonth: ref.getMonth() + 1, refYear: ref.getFullYear() };
}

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

// ---- dinheiro (centavos inteiros) ----
export const toCents = (value: number | string): number => {
  if (typeof value === 'number') return Math.round(value * 100);
  const normalized = value
    .trim()
    .replace(/\s|R\$/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const n = parseFloat(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export const formatBRL = (cents: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents || 0) / 100);

/** Divide um total em `n` partes inteiras; a última absorve o resto. */
export const splitInstallments = (totalCents: number, n: number): number[] => {
  if (n <= 1) return [totalCents];
  const base = Math.floor(totalCents / n);
  const parts = new Array(n).fill(base);
  parts[n - 1] = totalCents - base * (n - 1);
  return parts;
};

/**
 * Divide um total em `n` partes iguais pra dividir uma despesa entre pessoas
 * (diferente de `splitInstallments`, que é pra parcelas de fatura). O resto
 * em centavos vai 1 a 1 pras primeiras pessoas, em vez de empilhar tudo numa
 * pessoa só — senão, quem sempre cai por último acumula o resto despesa
 * após despesa.
 */
export const equalSplitCents = (totalCents: number, n: number): number[] => {
  if (n <= 1) return [totalCents];
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
};
