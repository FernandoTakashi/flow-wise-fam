-- Investimentos vindos do banco (Pluggy), no lugar do cadastro manual.
-- 1) as aplicações ativas de cada conexão, relidas a cada sincronização.
--    Escrita só pelo backend (service_role); o cliente só lê.
create table if not exists public.bank_investments (
  id                uuid primary key default gen_random_uuid(),
  wallet_id         uuid not null references public.wallets (id) on delete cascade,
  connection_id     uuid not null references public.bank_connections (id) on delete cascade,
  external_id       text not null unique,
  name              text not null,
  type              text,
  subtype           text,
  issuer            text,
  balance_cents     bigint not null,
  -- valor aplicado; null quando o banco não informa
  applied_cents     bigint,
  -- ex.: 100 + CDI = 100% do CDI; fixed_annual_rate = taxa prefixada (% a.a.)
  rate              numeric,
  rate_type         text,
  fixed_annual_rate numeric,
  purchase_date     date,
  due_date          date,
  refreshed_at      timestamptz not null default now(),
  created_at        timestamptz not null default now()
);
create index if not exists bank_investments_wallet_idx on public.bank_investments (wallet_id);

alter table public.bank_investments enable row level security;
drop policy if exists bank_investments_read on public.bank_investments;
create policy bank_investments_read on public.bank_investments
  for select using (public.is_wallet_member(wallet_id));

-- 2) aplicação/resgate no extrato: é o que diz quanto foi guardado no mês
alter table public.transactions
  add column if not exists invest_move boolean not null default false;
