// "Quem usa este cartão": alguém da carteira ou uma pessoa de fora.
import { useState } from 'react';
import { House } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { otherWho, personOfWho } from '@/core';
import { NEW_PERSON, useOtherOptions } from '@/hooks/use-options';
import { useRun } from '@/hooks/use-run';
import type { Account } from '@/types';
import { IconTile } from '@/components/ListRow';
import { RowSelect } from '@/components/Picker';
import { NewPerson } from './NewPerson';

const OURS = 'ours';

export function CardUser({ card }: { card: Account }) {
  const { today, otherPeople, updateAccount } = useFinance();
  const { busy, run } = useRun();
  const [naming, setNaming] = useState(false);
  const user = otherPeople.find((p) => p.id === card.otherPersonId);
  const options = [{ value: OURS, label: 'É nosso', icon: <IconTile Icon={House} /> }, ...useOtherOptions({ withNew: true, keep: card.otherPersonId })];

  return (
    <div>
      <RowSelect label="Quem usa" title="Quem usa este cartão?" value={user ? otherWho(user.id) : OURS} disabled={busy} options={options}
        onChange={(v) => {
          if (v === NEW_PERSON) { setNaming(true); return; }
          void run(() => updateAccount(card.id, { otherPersonId: personOfWho(v) }), v === OURS ? 'O cartão voltou para os seus gastos' : 'O cartão saiu dos seus gastos');
        }} />
      {user && <p className="mt-2 text-[14px] text-muted-foreground">As compras ficam fora dos seus gastos. A fatura conta como o que {user.name} te deve.</p>}
      <NewPerson open={naming} since={today} onClose={() => setNaming(false)} done="O cartão saiu dos seus gastos"
        onCreated={(id) => updateAccount(card.id, { otherPersonId: id })} />
    </div>
  );
}
