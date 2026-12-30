// Os cartões empilhados. Tocar puxa um pra frente e mostra as faturas dele.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, bankKey, type InvoiceView } from '@/core';
import { isoParts, MONTHS_PT_SHORT } from '@/lib/dates';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account } from '@/types';
import { Button } from '@/components/ui/button';
import { BankLogo } from './BankLogo';
import { InvoiceDetail } from './InvoiceDetail';
import { firstName, invoiceAmount, invoiceMonthLabel } from './names';
import './bank.css';

/** a animação de entrada roda uma vez por abertura do app, não a cada troca de tela */
let introPlayed = false;

function look(a: Account): string {
  const bank = bankKey(a);
  const level = (a.bank?.level ?? '').toUpperCase();
  if (bank === 'itau') return level === 'BLACK' ? 'itau-black' : 'itau';
  if (bank === 'nubank') return level === 'PLATINUM' ? 'nubank-platinum' : level === 'BLACK' ? 'nubank-black' : 'nubank';
  if (bank === 'bradesco') return level === 'BLACK' ? 'bradesco-black' : 'bradesco';
  return 'outro';
}

/** `actions` = botões extras do cartão aberto (só cartão que não vem do banco usa). */
export function CardWallet({ openId, onOpen, actions }: {
  openId: string | null; onOpen: (id: string | null) => void;
  actions?: (card: Account, view: InvoiceView) => ReactNode;
}) {
  const { cards, cardNow, memberName } = useFinance();
  const [intro, setIntro] = useState(!introPlayed);
  const [panelH, setPanelH] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // quem precisa ser pago primeiro; paga e sem compra vão pro fim
  const list = useMemo(() => cards.map((card) => ({ card, now: cardNow(card.id) })).sort((a, b) => {
    const rank = (v: InvoiceView) => (v.totalCents === 0 ? 2 : v.phase === 'paid' ? 1 : 0);
    return rank(a.now) - rank(b.now) || a.now.dueISO.localeCompare(b.now.dueISO);
  }), [cards, cardNow]);
  const opened = list.find((x) => x.card.id === openId);
  const openedId = opened?.card.id ?? null;

  useEffect(() => {
    if (!intro) return;
    introPlayed = true;
    const t = setTimeout(() => setIntro(false), 1400);
    return () => clearTimeout(t);
  }, [intro]);

  useEffect(() => {
    if (!openedId) return;
    setIntro(false);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }, [openedId]);

  // a altura acompanha o painel (ver todas as compras, trocar de fatura)
  useLayoutEffect(() => {
    const el = panel.current;
    if (!openedId || !el) return;
    const measure = () => setPanelH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [openedId]);

  if (list.length === 0) return null;
  return (
    <div ref={root} className="wallet">
      <div className="wallet-stack" data-intro={intro || undefined} data-open={opened ? '' : undefined}
        style={{ '--n': list.length, ...(opened ? { height: `calc(var(--h) + ${panelH + 28}px)` } : {}) } as CSSProperties}>
        {list.map(({ card, now }, i) => (
          <button key={card.id} type="button" className="bank-card" data-look={look(card)} style={{ '--i': i } as CSSProperties}
            aria-expanded={openedId === card.id} onClick={() => onOpen(openedId === card.id ? null : card.id)}>
            <CardArt card={card} />
            <span className="absolute inset-x-[18px] top-0 flex h-[62px] items-center gap-3">
              <span className="h-8 w-8 shrink-0"><BankLogo bank={bankKey(card)} /></span>
              <span className="min-w-0 flex-1 leading-[1.25]">
                <span className="block truncate font-semibold">{accountLabel(card)}</span>
                <span className="bank-card-value block truncate text-[14px] opacity-85">{now.totalCents === 0 ? 'sem compras' : invoiceMonthLabel(now)}</span>
              </span>
              <span className="bank-card-value shrink-0 self-start pt-[10px] font-semibold leading-[1.25]">{formatBRL(invoiceAmount(now))}</span>
            </span>
            <span className="absolute inset-x-[18px] bottom-[15px] flex items-end justify-between font-semibold">
              <span>
                {card.bank?.ownerId ? firstName(memberName(card.bank.ownerId)) : ''}
                {card.bank?.number && card.bank.number !== '0000' ? `, final ${card.bank.number}` : ''}
              </span>
              <Brand brand={card.bank?.brand ?? null} />
            </span>
            <span className="bank-card-sheen" />
          </button>
        ))}
        {opened && (
          <div ref={panel} key={opened.card.id} className="wallet-panel">
            <CardPanel card={opened.card} main={opened.now} onClose={() => onOpen(null)} actions={actions} />
          </div>
        )}
      </div>
    </div>
  );
}

function CardPanel({ card, main, onClose, actions }: {
  card: Account; main: InvoiceView; onClose: () => void;
  actions?: (card: Account, view: InvoiceView) => ReactNode;
}) {
  const { today, invoiceView, cardLimitCents, cardAvailableCents } = useFinance();
  const keyOf = (v: InvoiceView) => `${v.refYear}-${v.refMonth}`;
  const [ref, setRef] = useState(keyOf(main));

  // da última paga até onde houver parcela conhecida
  const { y, m } = isoParts(today);
  const views = Array.from({ length: 15 }, (_, i) => new Date(y, m - 2 + i, 1))
    .map((d) => invoiceView(card.id, d.getMonth(), d.getFullYear()))
    .filter((v) => keyOf(v) === keyOf(main) || (v.phase === 'upcoming' ? v.postedCents > 0 : v.totalCents > 0));
  const view = views.find((v) => keyOf(v) === ref) ?? main;
  const limit = cardLimitCents(card.id);
  const free = cardAvailableCents(card.id);
  const used = limit ? Math.min(1, Math.max(0, (limit - free) / limit)) : 0;

  return (
    <div>
      {views.length > 1 && (
        <div className="no-bar -mx-[22px] mb-4 flex gap-2 overflow-x-auto px-[22px]" role="group" aria-label="Mês da fatura">
          {views.map((v) => {
            const on = keyOf(v) === keyOf(view);
            return (
              <button key={keyOf(v)} type="button" aria-pressed={on} onClick={() => setRef(keyOf(v))}
                ref={(el) => { if (on && el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - 60; }}
                className={cn('h-11 shrink-0 rounded-full px-[17px] font-semibold transition-colors', on ? 'bg-ink text-white' : 'bg-muted', v.phase === 'late' && !on && 'text-bad')}>
                {MONTHS_PT_SHORT[v.refMonth - 1]}
              </button>
            );
          })}
        </div>
      )}
      <InvoiceDetail key={keyOf(view)} card={card} view={view} />

      <div className="mb-1.5 mt-6 h-2 overflow-hidden rounded bg-muted">
        <div data-bank={bankKey(card)} className="bank-tone grow h-full rounded" style={{ width: `${used * 100}%` }} />
      </div>
      <p className="text-[14px] text-muted-foreground">
        {limit == null ? 'O banco não informou o limite deste cartão.' : `Limite livre: ${formatBRL(free)} de ${formatBRL(limit)}`}
      </p>
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Button size="sm" onClick={onClose}>Guardar cartão</Button>
        {actions?.(card, view)}
      </div>
    </div>
  );
}

function CardArt({ card }: { card: Account }) {
  const kind = look(card);
  const chip = (
    <svg className="absolute left-5 top-[44%] w-[42px]" viewBox="0 0 42 32" aria-hidden="true">
      <rect width="42" height="32" rx="6" fill="#E3C27A" />
      <path d="M0 11h13v10H0M42 11H29v10h13M13 0v32M29 0v32" fill="none" stroke="#8A6A2A" strokeWidth="1.4" />
    </svg>
  );
  if (kind === 'itau-black') {
    return (
      <>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 330 208" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g fill="none" stroke="#EC7000" strokeWidth="1.6">
            <path d="M150 230a150 150 0 01200-150" /><path d="M176 230a126 126 0 01170-126" />
            <path d="M202 230a102 102 0 01140-102" /><path d="M228 230a78 78 0 01110-78" />
          </g>
        </svg>
        {chip}
      </>
    );
  }
  if (kind === 'itau') {
    return (
      <>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 330 208" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M330 40L120 208h210z" fill="#1D3F8C" /><path d="M330 110L208 208h122z" fill="#EC7000" />
        </svg>
        {chip}
      </>
    );
  }
  if (kind === 'outro') return chip;
  return (
    <>
      <span className={cn('absolute text-[color:var(--art)]', kind.startsWith('nubank')
        ? '-bottom-24 -right-[60px] h-[300px] w-[300px]' : '-bottom-28 -right-[54px] h-[270px] w-[270px]')}>
        <BankLogo bank={bankKey(card)} />
      </span>
      {chip}
    </>
  );
}

function Brand({ brand }: { brand: string | null }) {
  if (/visa/i.test(brand ?? '')) return <span className="font-[Arial,sans-serif] text-[25px] font-extrabold italic leading-none tracking-[-0.06em]">VISA</span>;
  if (/master/i.test(brand ?? '')) {
    return (
      <svg width="50" height="31" viewBox="0 0 50 31" role="img" aria-label="Mastercard">
        <circle cx="16" cy="15.5" r="15" fill="#EB001B" /><circle cx="34" cy="15.5" r="15" fill="#F79E1B" />
        <path d="M25 3.5a15 15 0 010 24 15 15 0 010-24" fill="#FF5F00" />
      </svg>
    );
  }
  return null;
}
