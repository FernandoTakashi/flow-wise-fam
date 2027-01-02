// Quanto as pessoas de fora precisam pagar para a parte delas não pesar nas contas até a
// próxima entrada. É só uma previsão: o livre não conta com isso até o dinheiro chegar.
import type { OtherPerson } from '@/types';
import type { CashAhead } from './cashAhead';
import { othersBalances } from './othersBalance';
import type { FinanceData } from './types';

export interface OwedPerson {
  person: OtherPerson;
  /** o que já saiu do nosso bolso por ela mais o que sai até a data, menos o que ela mandou */
  cents: number;
  /** o resto da dívida: compras dela em faturas que só vencem depois */
  laterCents: number;
}
export interface Owed {
  untilISO: string;
  cents: number;
  /** só quem deve, quem mais pesa até a data primeiro */
  people: OwedPerson[];
}

export function owedUntil(d: FinanceData, { events, next }: Pick<CashAhead, 'events' | 'next'>): Owed {
  const untilISO = next?.dateISO ?? events[events.length - 1]?.dateISO ?? d.today;
  const people = othersBalances(d).filter((b) => b.cents < 0).map((b) => {
    const debt = -b.cents;
    const soon = -b.entries.reduce((s, e) => s + (e.outISO <= untilISO ? e.cents : 0), 0);
    // devolução que só vem numa fatura futura não aumenta o que ela deve hoje
    const cents = Math.min(debt, Math.max(0, soon));
    return { person: b.person, cents, laterCents: debt - cents };
  }).sort((a, b) => b.cents - a.cents);
  return { untilISO, cents: people.reduce((s, p) => s + p.cents, 0), people };
}
