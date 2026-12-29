import { describe, expect, it } from 'vitest';
import { investmentRate, investmentTitle } from '@/core';

describe('investmentTitle', () => {
  it('tira a razão social e o caixa alta, mantendo as siglas', () => {
    expect(investmentTitle('CDB - BANCO EXEMPLO S.A. - SOCIEDADE DE CREDITO E INVESTIMENTO')).toBe('CDB - Banco Exemplo');
    expect(investmentTitle('LCI EXEMPLO S.A.')).toBe('LCI Exemplo');
    expect(investmentTitle('Fundo Exemplo RF')).toBe('Fundo Exemplo RF');
  });
});

describe('investmentRate', () => {
  it('escreve a taxa como o banco vende', () => {
    expect(investmentRate({ rate: 100, rateType: 'CDI', fixedAnnualRate: 0 })).toBe('100% do CDI');
    expect(investmentRate({ rate: 100, rateType: 'IPCA', fixedAnnualRate: 6.5 })).toBe('IPCA + 6,5% a.a.');
    expect(investmentRate({ rate: null, rateType: 'PREFIXADO', fixedAnnualRate: 12 })).toBe('12% a.a.');
    expect(investmentRate({ rate: null, rateType: null, fixedAnnualRate: null })).toBeNull();
  });
});
