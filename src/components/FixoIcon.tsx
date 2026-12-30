// O desenho de uma conta fixa, no quadradinho da linha.
import { useFixoIcon, type FixoLike } from '@/hooks/use-fixo-icon';
import { cn } from '@/lib/utils';

export function FixoIcon({ rec, className }: { rec: FixoLike; className?: string }) {
  const Icon = useFixoIcon()(rec);
  return (
    <span aria-hidden="true" className={cn('flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px]',
      rec.kind === 'income' ? 'bg-good/10 text-good' : 'bg-muted', className)}>
      <Icon className="h-[52%] w-[52%]" strokeWidth={2} />
    </span>
  );
}
