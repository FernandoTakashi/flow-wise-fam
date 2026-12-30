// Folha que sobe da base: é onde tudo que se toca abre os detalhes.
import type { ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Sheet({ open, onClose, title, header, children }: {
  open: boolean; onClose: () => void; title: ReactNode;
  /** topo próprio (ex.: na cor do banco); precisa conter um `SheetTitle` */
  header?: ReactNode; children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/40 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content aria-describedby={undefined}
          // o foco vai pra folha, não pro primeiro campo: no celular isso abriria o teclado
          onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
          className="sheet no-bar fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[90dvh] max-w-[480px] overflow-y-auto rounded-t-[28px] bg-background focus:outline-none">
          {header ?? <Dialog.Title className="px-6 pr-16 pt-7 text-[24px] leading-tight">{title}</Dialog.Title>}
          <div className={cn('px-6 pb-[calc(28px+env(safe-area-inset-bottom))]', header ? 'pt-3' : 'pt-1')}>{children}</div>
          <Dialog.Close aria-label="Fechar"
            className={cn('absolute right-4 top-4 flex h-11 w-11 items-center justify-center rounded-full', header ? 'hover:bg-black/10' : 'bg-muted')}>
            <X className="h-5 w-5" />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export const SheetTitle = Dialog.Title;
