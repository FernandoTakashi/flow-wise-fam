-- Empréstimos informados pelo banco. O app cria a conta fixa com as parcelas uma vez só
-- (handled); se a pessoa apagar ou mudar a conta fixa, vale a escolha dela.
-- Só o backend (service_role) lê e escreve: sem política, o cliente não acessa.
create table if not exists public.bank_loans (
  external_id    text primary key,
  wallet_id      uuid not null references public.wallets (id) on delete cascade,
  connection_id  uuid not null references public.bank_connections (id) on delete cascade,
  -- valor e dia da contratação: dizem qual entrada na conta é o dinheiro emprestado
  contract_cents bigint,
  contract_date  date,
  handled        boolean not null default false,
  created_at     timestamptz not null default now()
);
create index if not exists bank_loans_wallet_idx on public.bank_loans (wallet_id);
alter table public.bank_loans enable row level security;
