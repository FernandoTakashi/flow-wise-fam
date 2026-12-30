// Dinheiro em centavos inteiros. Nunca fazer aritmética financeira em reais.

/** Reais (número ou string "1.234,56" / "1234.56") → centavos inteiros. */
export const toCents = (value: number | string): number => {
  if (typeof value === 'number') {
    return Math.round(value * 100);
  }
  const normalized = value
    .trim()
    .replace(/\s|R\$/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '') // separador de milhar
    .replace(',', '.');
  const n = parseFloat(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/** Centavos → "R$ 1.234,56". */
export const formatBRL = (cents: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((cents || 0) / 100);

/**
 * Divide um total em `n` parcelas inteiras; a última absorve o resto,
 * garantindo que a soma bate exatamente com o total.
 */
export const splitInstallments = (totalCents: number, n: number): number[] => {
  if (n <= 1) return [totalCents];
  const base = Math.floor(totalCents / n);
  const parts = new Array(n).fill(base);
  parts[n - 1] = totalCents - base * (n - 1);
  return parts;
};

/**
 * Divide um total em `n` partes iguais pra dividir uma despesa entre pessoas
 * (não confundir com `splitInstallments`, que é pra parcelas de fatura).
 * O resto em centavos vai 1 a 1 pras primeiras pessoas, em vez de empilhar
 * tudo numa pessoa só — senão, quem sempre cai por último acumula o resto
 * despesa após despesa.
 */
export const equalSplitCents = (totalCents: number, n: number): number[] => {
  if (n <= 1) return [totalCents];
  const base = Math.floor(totalCents / n);
  const remainder = totalCents - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < remainder ? 1 : 0));
};
