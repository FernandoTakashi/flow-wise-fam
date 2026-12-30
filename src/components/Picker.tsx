// Escolher uma opção: a lista sobe numa folha, com desenho, grupo e a atual marcada.
import { useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sheet } from './Sheet';

export interface Option { value: string; label: string; hint?: string; icon?: ReactNode; group?: string }

export function RowSelect({ label, value, options, onChange, disabled, title, grid }: {
  label: string; value: string; options: Option[]; onChange: (value: string) => void; disabled?: boolean;
  /** pergunta no topo da lista; sem ela, o próprio nome do campo */
  title?: string;
  /** opções como quadros com desenho (categorias) */
  grid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v); };
  const groups = [...new Set(options.map((o) => o.group ?? ''))];

  return (
    <>
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={`${label}: ${current?.label ?? 'escolher'}`}
        className="flex min-h-[54px] w-full items-center justify-between gap-4 border-b border-border text-left transition-colors active:bg-muted/70 disabled:opacity-60">
        <span className="shrink-0 text-muted-foreground">{label}</span>
        <span className="flex min-w-0 items-center gap-2 font-semibold">
          {/* o desenho encolhe inteiro: logo, moldura e selo do cartão juntos */}
          {current?.icon && <span className="flex h-7 w-7 shrink-0 items-center justify-center"><span className="flex shrink-0 scale-75">{current.icon}</span></span>}
          <span className="truncate">{current?.label ?? 'Escolher'}</span>
          <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
        </span>
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title ?? label}>
        {groups.map((g) => {
          const items = options.filter((o) => (o.group ?? '') === g);
          return (
            <div key={g} role="radiogroup" aria-label={g || (title ?? label)}>
              {g && <h3 className="mb-1 mt-6 font-sans text-[15px] font-semibold tracking-normal text-muted-foreground">{g}</h3>}
              <div className={cn(grid ? 'grid grid-cols-3 gap-2 pt-3' : 'pt-1')}>
                {items.map((o) => {
                  const on = o.value === value;
                  return grid ? (
                    <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => pick(o.value)}
                      className={cn('flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-[18px] px-1.5 py-3 text-center text-[14px] font-semibold leading-tight transition-[transform,background-color] active:scale-[.97]',
                        on ? 'bg-ink text-white' : 'bg-muted')}>
                      {o.icon}<span className="line-clamp-2 [overflow-wrap:anywhere]">{o.label}</span>
                    </button>
                  ) : (
                    <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => pick(o.value)}
                      className="flex min-h-[58px] w-full items-center gap-[13px] border-b border-border py-2.5 text-left last:border-0 active:bg-muted/70">
                      {o.icon}
                      <span className="min-w-0 flex-1">
                        <span className={cn('block', on ? 'font-bold' : 'font-medium')}>{o.label}</span>
                        {o.hint && <span className="block text-[14px] text-muted-foreground">{o.hint}</span>}
                      </span>
                      <span aria-hidden="true" className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full', on ? 'bg-ink text-white' : 'border-2 border-border')}>
                        {on && <Check className="h-4 w-4" strokeWidth={3} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </Sheet>
    </>
  );
}
