import { useState } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { NewPerson } from '@/components/others/NewPerson';
import { PeopleRows } from '@/components/others/People';
import { EmptyState, PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';

export function Others() {
  const { otherPeople, today, reload } = useFinance();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader title="Dinheiro dos outros" back="/ajustes" subtitle="Cartão que outra pessoa usa e Pix que você só guarda. Fica fora da sua renda e dos seus gastos."
        action={<Button size="sm" onClick={() => setAdding(true)}>Nova</Button>} />
      {otherPeople.some((p) => !p.archived) ? <PeopleRows />
        : <EmptyState title="Ninguém por aqui" hint="Abra um Pix no Extrato, ou um cartão em Agora, e diga de quem é." />}
      <NewPerson open={adding} since={today} onClose={() => setAdding(false)} onCreated={reload} />
    </>
  );
}
