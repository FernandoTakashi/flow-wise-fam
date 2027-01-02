// "Se ela pagar, sobra quanto?": a conta do topo da tela com a parte que outra pessoa deve até lá.
import { ChevronRight } from 'lucide-react';
import type { Owed } from '@/core';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';

export function OwedLine({ owed, freeCents, dated, hidden, onOpen }: {
  owed: Owed; freeCents: number;
  /** há uma próxima entrada: o título diz até quando */
  dated: boolean;
  /** some sem mudar o lugar da curva, que está debaixo do dedo */
  hidden: boolean; onOpen: () => void;
}) {
  if (owed.cents === 0) return null;
  const names = owed.people.filter((p) => p.cents > 0).map((p) => p.person.name);
  const who = names.length > 2 ? 'quem te deve' : names.join(' e ');
  const many = names.length === 2;
  const after = freeCents + owed.cents;
  const then = after < 0 ? <>ainda faltam <b>{formatBRL(-after)}</b></>
    : after === 0 ? 'não falta nada'
      : freeCents < 0 ? <>sobram <b>{formatBRL(after)}</b></> : <>o livre vai para <b>{formatBRL(after)}</b></>;
  return (
    <button type="button" onClick={onOpen} tabIndex={hidden ? -1 : undefined}
      className={cn('mt-3 flex min-h-[56px] w-full max-w-[44ch] items-center gap-3 rounded-[14px] bg-muted px-4 py-3 text-left text-[15px] transition-colors active:bg-secondary lg:hover:bg-secondary', hidden && 'invisible')}>
      <span className="min-w-0 flex-1">Se {who} {many ? 'pagarem' : 'pagar'} os {formatBRL(owed.cents)} que {many ? 'devem' : 'deve'}{dated && ' até lá'}, {then}.</span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </button>
  );
}
