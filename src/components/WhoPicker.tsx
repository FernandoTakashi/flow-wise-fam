import { useState } from 'react';
import { Check, UserPlus, Users } from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useFinance } from '@/contexts/FinanceContext';
import { useWhoOptions } from '@/hooks/use-who-options';
import { useToast } from '@/hooks/use-toast';
import { WHO_JOINT, WHO_NONE, whoOf, whoPatch } from '@/core';
import { cn } from '@/lib/utils';
import type { Transaction } from '@/types';

/** Diz quem gastou em um toque, direto na lista. Opcional: vazio é um estado normal. */
export function WhoPicker({ t, disabled }: { t: Transaction; disabled?: boolean }) {
  const { updateTransaction } = useFinance();
  const { toast } = useToast();
  const options = useWhoOptions();
  const [saving, setSaving] = useState(false);
  const who = whoOf(t);
  const label = options.find((o) => o.value === who)?.label ?? '—';

  const pick = async (value: string) => {
    if (value === who) return;
    setSaving(true);
    try { await updateTransaction(t.id, whoPatch(value)); }
    catch (e) { toast({ title: 'Não deu pra salvar quem gastou', description: (e as Error).message, variant: 'destructive' }); }
    finally { setSaving(false); }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled || saving}>
        <button type="button"
          aria-label={who === WHO_NONE ? 'Definir quem gastou' : `Quem gastou: ${label}`}
          className={cn(
            'inline-flex h-8 max-w-full items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold transition-colors disabled:opacity-60',
            who === WHO_NONE
              ? 'border-dashed border-[#D5C7BD] text-[#7E6E66] hover:border-[#A9968C]'
              : 'border-[#DCEDE7] bg-[#F4F9F7] text-[#1F6B67]',
          )}>
          {who === WHO_NONE ? <UserPlus className="h-3.5 w-3.5 shrink-0" /> : who === WHO_JOINT && <Users className="h-3.5 w-3.5 shrink-0" />}
          <span className="truncate">{saving ? 'Salvando…' : who === WHO_NONE ? 'Quem?' : label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {options.map((o) => (
          <DropdownMenuItem key={o.value} onSelect={() => { void pick(o.value); }} className="min-h-10 gap-2 text-[13.5px]">
            <Check className={cn('h-4 w-4', o.value !== who && 'invisible')} /> {o.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
