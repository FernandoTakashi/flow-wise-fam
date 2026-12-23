/** Descrição comparável: sem acento, sem números/pontuação, maiúscula, espaços únicos. */
export function normalizeDesc(s: string): string {
  return (s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
