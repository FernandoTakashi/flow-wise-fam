// Linhas de lista das telas de ajuste: uma leva a outro lugar, a outra só informa.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const LINE = 'flex min-h-[62px] w-full items-center gap-[13px] border-b border-border py-2.5 text-left transition-colors active:bg-muted/70 lg:hover:bg-muted/50';

/** Quadradinho com desenho, do mesmo tamanho do logo do banco. */
export const IconTile = ({ Icon, className }: { Icon: LucideIcon; className?: string }) => (
  <span aria-hidden="true" className={cn('flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-muted', className)}><Icon className="h-5 w-5" /></span>
);

/** Vai pra outra tela (`to`) ou abre algo aqui mesmo (`onClick`). */
export function NavRow({ to, onClick, Icon, badge, label, hint, warn, value, wrap }: {
  to?: string; onClick?: () => void; Icon?: LucideIcon; badge?: ReactNode; label: string; hint?: ReactNode; warn?: boolean; value?: ReactNode;
  /** frase inteira no lugar de um nome curto: quebra linha em vez de cortar */
  wrap?: boolean;
}) {
  const body = (
    <>
      {badge ?? (Icon && <IconTile Icon={Icon} />)}
      <span className="min-w-0 flex-1">
        <span className={cn('block font-semibold', wrap ? 'leading-snug' : 'truncate')}>{label}</span>
        {hint && <span className={cn('block text-[14px] leading-snug', warn ? 'text-bad' : 'text-muted-foreground')}>{hint}</span>}
      </span>
      {value && <span className="shrink-0 font-semibold">{value}</span>}
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
    </>
  );
  return to ? <Link to={to} onClick={onClick} className={LINE}>{body}</Link> : <button type="button" onClick={onClick} className={LINE}>{body}</button>;
}

/** Nome à esquerda, valor à direita, sem toque. */
export const Fact = ({ label, value }: { label: string; value: ReactNode }) => (
  <div className="flex min-h-[54px] items-center justify-between gap-4 border-b border-border">
    <span className="shrink-0 text-muted-foreground">{label}</span><span className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{value}</span>
  </div>
);
