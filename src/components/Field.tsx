import type { ReactNode } from 'react';

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-[14px] text-muted-foreground">{label}</span>
    {children}
    {hint && <span className="mt-1.5 block text-[14px] text-muted-foreground">{hint}</span>}
  </label>
);
