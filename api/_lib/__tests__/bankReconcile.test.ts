import { describe, expect, it } from 'vitest';
import { matchTextFrom, normalizeDesc, occurrencesBetween } from '../bankReconcile.js';

describe('regra aprendida de fixo', () => {
  it('normaliza acento, número e pontuação', () => {
    expect(normalizeDesc('Débito automático DA CLARO S.A 11/2026')).toBe('DEBITO AUTOMATICO DA CLARO S A');
  });

  it('a regra do mês passado casa com a descrição deste mês', () => {
    const rule = matchTextFrom('Débito automático DA CLARO S.A')!;
    expect(rule).toBe('CLARO S A');
    expect(normalizeDesc('Debito automatico DA CLARO S.A. ref 12').includes(rule)).toBe(true);
  });

  it('ignora o começo genérico: boleto de um banco não vira regra pra qualquer boleto', () => {
    const rule = matchTextFrom('Pagamento de boleto BANCO EXEMPLO FINANCIAMENTOS')!;
    expect(rule).toBe('BANCO EXEMPLO FINANCIAMENTOS');
    expect(normalizeDesc('Pagamento de boleto BANCO OUTRO').includes(rule)).toBe(false);
    expect(matchTextFrom('Transferência enviada pelo Pix')).toBeNull();
  });

  it('empréstimo só gera ocorrência até a última parcela', () => {
    const r = { day: 8, start_date: '2026-10-01', end_date: null, installments_total: 6, installments_done: 4 };
    expect(occurrencesBetween(r, '2026-10-01', '2026-12-23').map((o) => o.month)).toEqual([10, 11]);
  });

  it('descrição curta demais não vira regra', () => {
    expect(matchTextFrom('PIX 12,00')).toBeNull();
  });
});
