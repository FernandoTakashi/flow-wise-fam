import { describe, expect, it } from 'vitest';
import { canReloadNow, TYPING_MS } from '../appUpdate';

describe('canReloadNow', () => {
  const idle = { dialogOpen: false, fieldFocused: false, lastInputMs: null };
  const now = 1_000_000;

  it('recarrega quando ninguém está preenchendo nada', () => {
    expect(canReloadNow(idle, now)).toBe(true);
    expect(canReloadNow({ ...idle, lastInputMs: now - TYPING_MS - 1 }, now)).toBe(true);
  });

  it('espera com janela aberta, campo em foco ou digitação recente', () => {
    expect(canReloadNow({ ...idle, dialogOpen: true }, now)).toBe(false);
    expect(canReloadNow({ ...idle, fieldFocused: true }, now)).toBe(false);
    expect(canReloadNow({ ...idle, lastInputMs: now - 1000 }, now)).toBe(false);
  });
});
