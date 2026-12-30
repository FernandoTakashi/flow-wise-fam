// Pontos e desenho da curva de saldo da tela Agora.
import type { CashAhead, CashEvent } from '@/core';

export interface BalancePoint {
  /** 0 = agora; 1 = fim de hoje; 2 = fim de amanhã... */
  at: number;
  /** null = agora */
  dateISO: string | null;
  cents: number;
  /** o que entrou ou saiu nesse dia */
  events: CashEvent[];
  kind: 'step' | 'tight' | 'in';
}

const daysBetween = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** Um ponto por dia em que algo acontece, de agora até a próxima entrada. Conta atrasada pesa hoje. */
export function balancePoints({ startCents, events, next }: CashAhead, today: string): BalancePoint[] {
  const out: BalancePoint[] = [{ at: 0, dateISO: null, cents: startCents, events: [], kind: 'step' }];
  for (const e of events) {
    const dateISO = e.dateISO < today ? today : e.dateISO;
    const last = out[out.length - 1];
    if (last.dateISO === dateISO) { last.cents += e.cents; last.events.push(e); }
    else out.push({ at: daysBetween(today, dateISO) + 1, dateISO, cents: last.cents + e.cents, events: [e], kind: 'step' });
  }
  const tight = out[out.length - 1];
  tight.kind = 'tight';
  if (next) {
    const dateISO = next.dateISO < today ? today : next.dateISO;
    // conta que vence no dia da entrada sai antes: a entrada fica um passo à frente
    out.push({ at: Math.max(tight.at + 1, daysBetween(today, dateISO) + 1), dateISO, cents: tight.cents + next.cents, events: [next], kind: 'in' });
  }
  return out;
}

export interface XY { x: number; y: number }

/**
 * O saldo fica parado entre uma conta e outra e desce (ou sobe) numa curva curta que
 * termina no dia certo. `ease` é a largura máxima dessa curva. Nunca passa dos valores reais.
 */
export function balanceCurve(points: XY[], ease: number): string {
  if (points.length === 0) return '';
  const n = (v: number) => Math.round(v * 10) / 10;
  let d = `M${n(points[0].x)} ${n(points[0].y)}`;
  for (let i = 1; i < points.length; i += 1) {
    const from = points[i - 1]; const to = points[i];
    const start = Math.max(from.x, to.x - ease);
    if (start > from.x) d += `H${n(start)}`;
    const mid = n((start + to.x) / 2);
    d += `C${mid} ${n(from.y)} ${mid} ${n(to.y)} ${n(to.x)} ${n(to.y)}`;
  }
  return d;
}

