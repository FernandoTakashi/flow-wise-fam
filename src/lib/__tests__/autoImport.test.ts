import { describe, expect, it } from 'vitest';
import { canRetry, importNotice, isImportStale } from '@/lib/autoImport';

const now = Date.parse('2026-12-23T12:00:00Z');
const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();
const acc = (last: string | null, o = {}) => ({ account_id: 'a', import_from: '2026-11-01', last_import_at: last, ...o });

describe('isImportStale', () => {
  it('só passa a valer depois de 12 h', () => {
    expect(isImportStale([acc(hoursAgo(11))], now)).toBe(false);
    expect(isImportStale([acc(hoursAgo(13))], now)).toBe(true);
  });
  it('basta uma conta atrasada, ou que nunca importou', () => {
    expect(isImportStale([acc(hoursAgo(1)), acc(hoursAgo(30))], now)).toBe(true);
    expect(isImportStale([acc(null)], now)).toBe(true);
  });
  it('ignora conta não ligada; carteira sem banco nunca importa', () => {
    expect(isImportStale([acc(null, { account_id: null }), acc(null, { import_from: null })], now)).toBe(false);
    expect(isImportStale([], now)).toBe(false);
  });
});

describe('canRetry', () => {
  it('espera 1 h depois da última tentativa', () => {
    expect(canRetry(null, now)).toBe(true);
    expect(canRetry(String(now - 30 * 60_000), now)).toBe(false);
    expect(canRetry(String(now - 61 * 60_000), now)).toBe(true);
  });
  it('valor inválido ou no futuro não trava', () => {
    expect(canRetry('lixo', now)).toBe(true);
    expect(canRetry(String(now + 5 * 60_000), now)).toBe(true);
  });
});

describe('importNotice', () => {
  it('fica em silêncio sem novidade; avisa quando entrou algo ou deu erro', () => {
    expect(importNotice({ created: 0, errors: [] })).toBeNull();
    expect(importNotice({ created: 1, errors: [] })?.title).toBe('1 lançamento novo do banco');
    expect(importNotice({ created: 4, errors: [] })?.title).toBe('4 lançamentos novos do banco');
    expect(importNotice({ created: 4, errors: ['x'] })).toMatchObject({ failed: true, description: 'x' });
  });
});
