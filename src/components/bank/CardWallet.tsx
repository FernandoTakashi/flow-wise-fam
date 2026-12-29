// Os cartões dentro da carteira. Tocar puxa o cartão pra fora e mostra as faturas dele.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useFinance } from '@/contexts/FinanceContext';
import { accountLabel, bankKey, type InvoiceView } from '@/core';
import { formatDayMonthShort, isoParts } from '@/lib/dates';
import { merchantName } from '@/lib/merchant';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Account } from '@/types';
import { BankLogo } from './BankLogo';
import { firstName } from './names';
import { invoiceAmount, PHASE_LABEL, phaseLong, phaseShort } from './phase';
import './bank.css';

const PREVIEW = 5;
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

/** `actions` = botões extras do cartão aberto; `bare` = sem título (a página já tem o dela). */
export function CardWallet({ actions, bare }: { bare?: boolean; actions?: (card: Account, view: InvoiceView) => ReactNode }) {
  const { cards, cardNow, memberName } = useFinance();
  const [openId, setOpenId] = useState<string | null>(null);
  const [intro, setIntro] = useState(!introPlayed);
  const [panelH, setPanelH] = useState(0);
  const root = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // quem precisa ser pago primeiro; cartão sem compra vai pro fim
  const list = useMemo(() => cards.map((card) => ({ card, now: cardNow(card.id) })).sort((a, b) => {
    const empty = Number(a.now.main.dueCents === 0) - Number(b.now.main.dueCents === 0);
    return empty || a.now.main.dueISO.localeCompare(b.now.main.dueISO);
  }), [cards, cardNow]);

  useEffect(() => {
    if (!intro) return;
    introPlayed = true;
    const t = setTimeout(() => setIntro(false), 1400);
    return () => clearTimeout(t);
  }, [intro]);

  // a altura acompanha o painel (ver todas as compras, trocar de fatura)
  useLayoutEffect(() => {
    const el = panel.current;
    if (!openId || !el) return;
    const measure = () => setPanelH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [openId]);

  if (list.length === 0) return null;

  const toggle = (id: string) => {
    setIntro(false);
    const opening = openId !== id;
    setOpenId(opening ? id : null);
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (opening) requestAnimationFrame(() => root.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }));
  };
  const opened = list.find((x) => x.card.id === openId);

  const unpaid = list.flatMap(({ card, now }) => [now.toPay, now.open]
    .filter((v): v is InvoiceView => !!v && v.dueCents > 0).map((v) => ({ card, v })))
    .sort((a, b) => a.v.dueISO.localeCompare(b.v.dueISO));
  const total = unpaid.reduce((s, x) => s + x.v.dueCents, 0);

  return (
    <section ref={root} className="wallet">
      {!bare && <h2 className="mb-3 font-display text-[21px] font-bold leading-tight tracking-[-0.02em]">Cartões</h2>}
      <div className="wallet-stack" data-intro={intro || undefined} data-open={opened ? '' : undefined}
        style={{ '--n': list.length, ...(opened ? { height: `calc(var(--h) + ${panelH + 28}px)` } : {}) } as CSSProperties}>
        <div className="wallet-back" />
        {list.map(({ card, now }, i) => (
          <button key={card.id} type="button" className="bank-card" data-look={look(card)} style={{ '--i': i } as CSSProperties}
            aria-expanded={openId === card.id} onClick={() => toggle(card.id)}>
            <CardArt card={card} />
            <span className="absolute inset-x-4 top-0 flex h-16 items-center gap-[11px]">
              <span className="h-9 w-9 shrink-0"><BankLogo bank={bankKey(card)} /></span>
              <span className="min-w-0 flex-1 leading-[1.22]">
                <span className="block truncate text-[15px] font-bold">{accountLabel(card)}</span>
                {card.bank?.ownerId && <span className="block text-[13px] opacity-90">{firstName(memberName(card.bank.ownerId))}</span>}
              </span>
              <span className="bank-card-value shrink-0 text-right leading-[1.22]">
                <span className="block text-[15px] font-bold tabular-nums">{formatBRL(invoiceAmount(now.main))}</span>
                <span className="block text-[13px] opacity-90">{phaseShort(now.main)}</span>
              </span>
            </span>
            <span className="absolute inset-x-5 bottom-[15px] flex items-end justify-between text-[16px] font-semibold">
              <span>{card.bank?.number && card.bank.number !== '0000' ? `final ${card.bank.number}` : ''}</span>
              <Brand brand={card.bank?.brand ?? null} />
            </span>
            <span className="bank-card-sheen" />
          </button>
        ))}
        <div className="wallet-pocket">
          <img src="/favicon.svg" alt="" className="absolute right-[26px] top-[26px] h-[46px] w-[46px] rounded-[13px]" />
          <div className="text-[15px]">Faturas a pagar</div>
          <div className="font-display text-[31px] font-bold leading-[1.1] tracking-[-0.02em] tabular-nums">{formatBRL(total)}</div>
          <div className="text-[15px]">{unpaid[0] ? `A próxima vence ${formatDayMonthShort(unpaid[0].v.dueISO)}` : 'Tudo pago'}</div>
        </div>
        {opened && (
          <div ref={panel} key={opened.card.id} className="wallet-panel">
            <CardPanel card={opened.card} main={opened.now.main} onClose={() => toggle(opened.card.id)} actions={actions} />
          </div>
        )}
      </div>
    </section>
  );
}

function CardPanel({ card, main, onClose, actions }: {
  card: Account; main: InvoiceView; onClose: () => void;
  actions?: (card: Account, view: InvoiceView) => ReactNode;
}) {
  const { today, invoiceView, cardLimitCents, cardAvailableCents } = useFinance();
  const keyOf = (v: InvoiceView) => `${v.refYear}-${v.refMonth}`;
  const [ref, setRef] = useState(keyOf(main));
  const [all, setAll] = useState(false);

  // da última paga até onde houver parcela conhecida
  const { y, m } = isoParts(today);
  const views = Array.from({ length: 15 }, (_, i) => new Date(y, m - 2 + i, 1))
    .map((d) => invoiceView(card.id, d.getMonth(), d.getFullYear()))
    .filter((v) => keyOf(v) === keyOf(main) || (v.phase === 'upcoming' ? v.postedCents > 0 : v.totalCents > 0));
  const view = views.find((v) => keyOf(v) === ref) ?? main;
  const rows = [...view.rows].sort((a, b) => b.dateISO.localeCompare(a.dateISO));
  const limit = cardLimitCents(card.id);
  const free = cardAvailableCents(card.id);
  const used = limit ? Math.min(1, Math.max(0, (limit - free) / limit)) : 0;
  const pendingFixed = view.phase === 'open' ? view.projectedCents - view.postedCents : 0;
  const managed = !!card.bank?.importFrom;

  return (
    <div className="text-[15px]">
      {views.length > 1 && (
        <div className="-mx-[14px] mb-4 flex gap-2 overflow-x-auto px-[14px] pb-1 [scrollbar-width:none]" role="group" aria-label="Faturas do cartão">
          {views.map((v) => {
            const on = keyOf(v) === keyOf(view);
            return (
              <button key={keyOf(v)} type="button" aria-pressed={on} onClick={() => { setRef(keyOf(v)); setAll(false); }}
                ref={(el) => { if (on && el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - 60; }}
                className={cn('shrink-0 rounded-[13px] px-3.5 py-2 text-left leading-tight', on ? 'bg-ink text-on-ink' : 'bg-[#EFE6DF]')}>
                <span className="block text-[14px] font-bold">{formatDayMonthShort(v.dueISO)}</span>
                <span className={cn('block text-[13px]', v.phase === 'late' && !on && 'font-semibold text-[#B3321C]')}>{PHASE_LABEL[v.phase]}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="flex items-end justify-between gap-3">
        <div>
          <div>Fatura {PHASE_LABEL[view.phase]}</div>
          <div className="font-display text-[34px] font-bold leading-[1.1] tracking-[-0.02em] tabular-nums">{formatBRL(invoiceAmount(view))}</div>
        </div>
        {view.phase === 'paid' && <span className="rounded-[14px] bg-[#DDF1E6] px-[18px] py-3 font-bold text-[#17603F]">Paga</span>}
      </div>
      <p className="mt-1 text-[14px] text-muted-foreground">
        {phaseLong(view)}.
        {pendingFixed > 0 && ` Ainda devem entrar ${formatBRL(pendingFixed)} em fixos.`}
        {view.phase !== 'paid' && view.paidCents > 0 && ` Você já pagou ${formatBRL(view.paidCents)} dos ${formatBRL(view.totalCents)}.`}
        {managed && (view.phase === 'closed' || view.phase === 'late') && ' O pagamento aparece aqui sozinho quando o banco registrar.'}
      </p>

      <div className="mb-1.5 mt-[18px] h-3 overflow-hidden rounded-md bg-[#E9DED6]">
        <div data-bank={bankKey(card)} className="bank-tone wallet-bar h-full rounded-md" style={{ width: `${used * 100}%` }} />
      </div>
      <p className="text-[14px] text-muted-foreground">
        {limit == null ? 'O banco não informou o limite deste cartão' : `Livre ${formatBRL(free)} de ${formatBRL(limit)}`}
      </p>

      <ul className="mt-3">
        {rows.length === 0 && <li className="py-3 text-muted-foreground">Nenhuma compra nesta fatura.</li>}
        {(all ? rows : rows.slice(0, PREVIEW)).map((r) => (
          <li key={r.key} className="flex justify-between gap-3.5 border-b border-border py-3">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{merchantName(r.description)}</span>
              <span className="block text-[14px] text-muted-foreground">
                {formatDayMonthShort(r.dateISO)}
                {r.projected ? ', fixo previsto' : r.installmentOf && r.installmentOf > 1 ? `, parcela ${r.installmentNo} de ${r.installmentOf}` : r.type === 'fixo' ? ', fixo' : ''}
              </span>
            </span>
            <strong className="shrink-0 tabular-nums">{formatBRL(r.amountCents).replace(/R\$\s*/, '')}</strong>
          </li>
        ))}
      </ul>
      {view.invoice?.bankTotalCents != null && Math.abs(view.invoice.bankTotalCents - view.postedCents) > 5 && (
        <p className="mt-3 text-[14px] text-muted-foreground">
          O total é o cobrado pelo banco. As compras que estão no app somam {formatBRL(view.postedCents)}.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2.5">
        {rows.length > PREVIEW && (
          <button type="button" onClick={() => setAll((v) => !v)} className="h-[46px] rounded-[14px] bg-[#EFE6DF] px-5 font-bold">
            {all ? 'Ver menos' : `Ver as ${rows.length} compras`}
          </button>
        )}
        <button type="button" onClick={onClose} className="h-[46px] rounded-[14px] bg-[#EFE6DF] px-5 font-bold">Guardar cartão</button>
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
