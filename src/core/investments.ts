import type { Investment } from '@/types';
import type { FinanceData } from './types';

export function totalInvestedCents(d: FinanceData): number {
  return d.investments.reduce((s, i) => s + i.balanceCents, 0);
}

const ACRONYM = /^(CDB|RDB|LCI|LCA|LCD|LC|LF|CRI|CRA|COE|ETF|FII|FIA|FIC|FIM|FIDC|DI|CDI|IPCA|SELIC|RF|BTG|XP|PJ)$/;

/** O banco manda "CDB - BANCO TAL S.A. - SOCIEDADE DE CREDITO…": tira a razão social e o caixa alta. */
export function investmentTitle(name: string): string {
  const short = name.replace(/\s+S[./]?A\.?(\s.*)?$/i, '').trim() || name;
  if (short !== short.toUpperCase()) return short;
  return short.split(' ')
    .map((w) => (ACRONYM.test(w) || /\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase()))
    .join(' ');
}

const num = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

/** "100% do CDI", "IPCA + 6% a.a.", "12,5% a.a."; null quando o banco não informa a taxa. */
export function investmentRate(i: Pick<Investment, 'rate' | 'rateType' | 'fixedAnnualRate'>): string | null {
  const fixed = i.fixedAnnualRate && i.fixedAnnualRate > 0 ? `${num(i.fixedAnnualRate)}% a.a.` : null;
  const index = i.rateType && !/^(PRE|PREFIXAD[OA]|FIXED)/i.test(i.rateType) ? i.rateType : null;
  if (!index) return fixed;
  const pct = i.rate && i.rate > 0 ? i.rate : null;
  if (fixed) return `${pct && pct !== 100 ? `${num(pct)}% do ${index}` : index} + ${fixed}`;
  return pct ? `${num(pct)}% do ${index}` : index;
}
