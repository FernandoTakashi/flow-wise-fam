import { describe, expect, it } from 'vitest';
import { autoLinkRecurrences, matchTextFrom, normalizeDesc, occurrencesBetween } from '../bankReconcile.js';
import { fakeDb } from './fakeDb.js';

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

describe('débito que o banco já agendou', () => {
  it('é ligado ao fixo do mês; a parcela futura do cartão, não', async () => {
    const rec = (id: string, description: string, amount_cents: number, account_id: string) => ({
      id, wallet_id: 'w', active: true, kind: 'expense', description, account_id, category_id: null, day: 10, start_date: '2027-01-01',
      end_date: null, amount_cents, shared: false, match_text: null, installments_total: null, installments_done: 0,
    });
    const tx = (id: string, description: string, amount_cents: number, account_id: string, kind: string) => ({
      id, wallet_id: 'w', source: 'import', recurrence_id: null, recurrence_unlinked_at: null, date: '2027-01-11', kind: 'expense',
      description, amount_cents, account_id, installment_of: null, category_user_at: null, accounts: { kind }, status: 'pending',
    });
    const tables = {
      recurrences: [rec('tel', 'Telefone Exemplo', 26000, 'c'), rec('stream', 'Streaming Exemplo', 4490, 'k')],
      bank_accounts: ['c', 'k'].map((id) => ({ wallet_id: 'w', account_id: id, import_from: '2026-11-01' })),
      transactions: [tx('t', 'Débito automático TELEFONE SA', 17000, 'c', 'checking'), tx('s', 'STREAMING EXEMPLO', 4490, 'k', 'card')],
    };
    expect(await autoLinkRecurrences(fakeDb(tables), 'w', '2026-12-29')).toBe(1);
    expect(tables.transactions.map((t) => t.recurrence_id)).toEqual(['tel', null]);
  });
});

describe('compra de outra pessoa', () => {
  it('não é ligada sozinha à conta fixa, nem com o mesmo nome e valor', async () => {
    const tx = (id: string, o: Record<string, unknown>) => ({
      id, wallet_id: 'w', source: 'import', recurrence_id: null, recurrence_unlinked_at: null, date: '2026-12-10', kind: 'expense',
      description: 'STREAMING EXEMPLO', amount_cents: 4490, account_id: 'k', installment_no: null, installment_of: null, category_user_at: null,
      accounts: { kind: 'card', other_person_id: null }, other_person_id: null, other_cents: null, status: 'cleared', ...o,
    });
    const linked = async (o: Record<string, unknown>) => {
      const tables = {
        recurrences: [{
          id: 'r', wallet_id: 'w', active: true, kind: 'expense', description: 'Streaming Exemplo', account_id: 'k', category_id: null, day: 10, start_date: '2026-12-01',
          end_date: null, amount_cents: 4490, shared: false, match_text: null, installments_total: null, installments_done: 0,
        }],
        bank_accounts: ['k', 'bia'].map((id) => ({ wallet_id: 'w', account_id: id, import_from: '2026-12-01' })),
        transactions: [tx('t', o)],
      };
      return autoLinkRecurrences(fakeDb(tables), 'w', '2026-12-29');
    };
    const hers = { account_id: 'bia', accounts: { kind: 'card', other_person_id: 'b' } };
    expect(await linked({})).toBe(1);
    expect(await linked(hers)).toBe(0);
    expect(await linked({ other_person_id: 'b' })).toBe(0);
    expect(await linked({ ...hers, other_cents: 0 })).toBe(1);
    expect(await linked({ other_person_id: 'b', other_cents: 1000 })).toBe(1);
  });
});

describe('gasto lançado antes, quando o banco registra', () => {
  it('vira o do banco com a categoria dita, sem regra pros próximos e sem ligar de novo', async () => {
    const tx = (id: string, date: string) => ({
      id, wallet_id: 'w', source: 'import', recurrence_id: null, recurrence_unlinked_at: null, date, kind: 'expense', description: 'PIX ENVIADO CLINICA EXEMPLO',
      amount_cents: 20000, account_id: 'c', installment_no: null, installment_of: null, category_id: null, category_user_at: null, accounts: { kind: 'checking' }, status: 'cleared',
    });
    const tables: Record<string, Record<string, unknown>[]> = {
      recurrences: [{
        id: 'o', wallet_id: 'w', active: true, kind: 'expense', description: 'Dentista', account_id: 'c', category_id: 'saude', day: 30, start_date: '2026-12-30',
        end_date: '2026-12-30', amount_cents: 20000, shared: false, match_text: null, installments_total: null, installments_done: 0,
      }],
      bank_accounts: [{ wallet_id: 'w', account_id: 'c', import_from: '2026-11-01' }],
      transactions: [tx('antigo', '2026-12-12'), tx('certo', '2026-12-31')],
    };
    expect(await autoLinkRecurrences(fakeDb(tables), 'w', '2026-12-31')).toBe(1);
    expect(tables.transactions.map((t) => [t.recurrence_id, t.category_id])).toEqual([[null, null], ['o', 'saude']]);
    expect(tables.recurrences[0].match_text).toBeNull();
    expect(await autoLinkRecurrences(fakeDb(tables), 'w', '2026-12-31')).toBe(0);
  });
});
