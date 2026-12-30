import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-[14px] text-muted-foreground">{label}</span>
    {children}
    {hint && <span className="mt-1.5 block text-[14px] text-muted-foreground">{hint}</span>}
  </label>
);

/** Linha com escolha: usa a lista do próprio celular. */
export function RowSelect({ label, value, options, onChange, disabled }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; disabled?: boolean;
}) {
  return (
    <label className="relative flex min-h-[54px] items-center justify-between gap-4 border-b border-border focus-within:border-ink">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}
        className="h-[53px] min-w-0 flex-1 cursor-pointer appearance-none truncate bg-transparent pr-7 text-right font-semibold [text-align-last:right] focus:outline-none disabled:opacity-60">
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-0 h-5 w-5 text-muted-foreground" />
    </label>
  );
}
