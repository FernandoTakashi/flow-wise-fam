// "O que foi isto?": um gasto por vez, um toque por resposta. Ninguém precisa terminar.
import { useState } from 'react';
import { Check, ChevronLeft, CircleHelp, Plus, Tag } from 'lucide-react';
import { useFinance } from '@/contexts/FinanceContext';
import { categoriesFor, looseCents, type LooseGroup } from '@/core';
import { useAccountTitle } from '@/hooks/use-options';
import { useToast } from '@/hooks/use-toast';
import { MONTHS_PT } from '@/lib/dates';
import { iconFor } from '@/lib/icons';
import { formatBRL } from '@/lib/money';
import { dayTitle } from '@/lib/statement';
import { cn } from '@/lib/utils';
import { Field } from '@/components/Field';
import { NavRow } from '@/components/ListRow';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const looseCount = (list: LooseGroup[]): number => list.reduce((s, g) => s + g.txs.length, 0);

/** Convite pra dizer o que foram os gastos que o app não reconheceu. Some quando não há nenhum. */
export function LooseRow({ month, year }: { month: number; year: number }) {
  const { looseSpending } = useFinance();
  const [open, setOpen] = useState(false);
  const list = looseSpending(month, year);
  const n = looseCount(list);
  return (
    <>
      {n > 0 && (
        <NavRow wrap Icon={CircleHelp} label={n === 1 ? `Um gasto de ${formatBRL(looseCents(list))} sem categoria certa` : `${n} gastos sem categoria certa, ${formatBRL(looseCents(list))}`}
          hint="Diga o que foram com um toque cada." onClick={() => setOpen(true)} />
      )}
      <ClassifySheet open={open} month={month} year={year} onClose={() => setOpen(false)} />
    </>
  );
}

export function ClassifySheet({ open, month, year, onClose }: { open: boolean; month: number; year: number; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="O que foi isto?">
      <Queue key={`${open}`} month={month} year={year} onClose={onClose} />
    </Sheet>
  );
}

function Queue({ month, year, onClose }: { month: number; year: number; onClose: () => void }) {
  const finance = useFinance();
  const { today, categories, transactions, looseSpending, categorize, addCategory } = finance;
  const accountTitle = useAccountTitle();
  const { toast } = useToast();
  // a fila é a de quando a folha abriu: responder não embaralha o que falta
  const [queue] = useState(() => looseSpending(month, year));
  const [at, setAt] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [naming, setNaming] = useState(false);
  const g = queue[at];

  if (!g) {
    const done = Object.keys(answers).length;
    return (
      <div className="py-6 text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-muted motion-safe:animate-in motion-safe:zoom-in-75 motion-safe:duration-300"><Check className="h-8 w-8" strokeWidth={2.5} /></span>
        <p className="mt-4 text-[20px] font-bold">{done > 0 ? 'Pronto' : 'Nada por aqui'}</p>
        <p className="mx-auto mt-1 max-w-[32ch] text-muted-foreground">
          {done > 0 ? 'Quando um desses nomes aparecer de novo, o app já usa a categoria que você escolheu.' : `O app reconheceu todos os gastos de ${MONTHS_PT[month].toLowerCase()}.`}
        </p>
        <Button className="mt-6 w-full" onClick={onClose}>Fechar</Button>
      </div>
    );
  }

  const answer = (categoryId: string) => {
    setAnswers((a) => ({ ...a, [g.key]: categoryId }));
    setAt((i) => i + 1);
    // segue pro próximo sem esperar; se falhar, avisa e o gasto continua na lista
    categorize(g.ids, categoryId).catch((e: Error) => toast({ title: `${g.name} não foi salvo`, description: e.message, variant: 'destructive' }));
  };
  const [last] = g.txs;
  const where = accountTitle(last.accountId);
  const others = g.ids.length - g.txs.length;

  return (
    <div>
      <div className="mt-3 flex h-1.5 gap-1" role="img" aria-label={`Gasto ${at + 1} de ${queue.length}`}>
        <span className="rounded bg-ink transition-[flex-grow] duration-300" style={{ flexGrow: at + 1 }} /><span className="rounded bg-muted transition-[flex-grow] duration-300" style={{ flexGrow: queue.length - at - 1 }} />
      </div>
      <div key={g.key} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-right-4 motion-safe:duration-200">
        <p className="mt-5 text-[18px] font-semibold leading-snug [overflow-wrap:anywhere]">{g.name}</p>
        <p className="font-display text-[40px] font-bold leading-tight tracking-[-0.03em]">{formatBRL(g.cents)}</p>
        <p className="text-[15px] text-muted-foreground">
          {g.txs.length > 1 ? `${g.txs.length} vezes, a última: ` : ''}{dayTitle(last.date, today)}{where && `, ${where}`}
          {others > 0 && `. Vale também para ${others === 1 ? 'mais um' : `mais ${others}`} de outros meses`}
        </p>

        {naming ? (
          <NewCategory onCancel={() => setNaming(false)} onSave={async (name) => { const id = await addCategory({ name, kind: 'expense' }); setNaming(false); answer(id); }} />
        ) : (
          <div className="mt-5 grid grid-cols-3 gap-2">
            {categoriesFor({ categories, transactions }, g.guess).map((c) => {
              const Icon = iconFor(c.name)?.Icon ?? Tag;
              const on = answers[g.key] === c.id; const guess = !answers[g.key] && c.id === g.guess;
              return (
                <button key={c.id} type="button" onClick={() => answer(c.id)}
                  className={cn('flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-[18px] px-1.5 py-2.5 text-center text-[14px] font-semibold leading-tight transition-[transform,background-color] active:scale-[.97]',
                    on ? 'bg-ink text-white' : guess ? 'bg-background ring-2 ring-inset ring-ink' : 'bg-muted')}>
                  <Icon aria-hidden="true" className="h-6 w-6" /><span className="line-clamp-2 [overflow-wrap:anywhere]">{c.name}</span>
                  {guess && <span className="text-[13px] font-medium text-muted-foreground">palpite</span>}
                </button>
              );
            })}
            <button type="button" onClick={() => setNaming(true)}
              className="flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-[18px] border-2 border-dashed border-border px-1.5 py-2.5 text-center text-[14px] font-semibold leading-tight transition-transform active:scale-[.97]">
              <Plus aria-hidden="true" className="h-6 w-6" />Criar outra
            </button>
          </div>
        )}
      </div>
      {!naming && (
        <div className="mt-4 flex gap-2.5">
          {at > 0 && <Button variant="secondary" size="icon" className="h-12 w-12 shrink-0" aria-label="Voltar para o anterior" onClick={() => setAt((i) => i - 1)}><ChevronLeft className="h-5 w-5" /></Button>}
          <Button variant="secondary" className="flex-1" onClick={() => setAt((i) => i + 1)}>{at < queue.length - 1 ? 'Pular este' : 'Terminar'}</Button>
        </div>
      )}
    </div>
  );
}

function NewCategory({ onSave, onCancel }: { onSave: (name: string) => Promise<void>; onCancel: () => void }) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="mt-5 grid gap-3" onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try { await onSave(name.trim()); }
      catch (err) { setBusy(false); toast({ title: 'Não deu certo', description: (err as Error).message, variant: 'destructive' }); }
    }}>
      <Field label="Nome da categoria"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Beleza, Pets, Família…" /></Field>
      <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Criando…' : 'Criar e usar'}</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>Voltar</Button>
    </form>
  );
}
