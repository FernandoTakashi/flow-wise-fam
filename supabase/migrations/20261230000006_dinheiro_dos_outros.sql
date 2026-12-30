-- Dinheiro que passa pela carteira mas é de outra pessoa: um cartão que ela usa, ou um Pix
-- que alguém só guarda. Marcar é opcional; os lançamentos do banco não mudam.
create table if not exists public.other_people (
  id          uuid primary key default gen_random_uuid(),
  wallet_id   uuid not null references public.wallets (id) on delete cascade,
  name        text not null check (length(trim(name)) > 0),
  -- a conta com a pessoa começa neste dia
  since       date not null,
  -- encerrada: some das telas, mas o que foi marcado continua fora dos gastos
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists other_people_wallet_idx on public.other_people (wallet_id);

alter table public.other_people enable row level security;
drop policy if exists other_people_members on public.other_people;
create policy other_people_members on public.other_people
  for all using (public.is_wallet_member(wallet_id)) with check (public.is_wallet_member(wallet_id));

alter table public.accounts
  add column if not exists other_person_id uuid references public.other_people (id) on delete set null;

-- other_cents: quanto é dela; vazio = tudo, 0 = é nosso mesmo no cartão de outra pessoa
alter table public.transactions
  add column if not exists other_person_id uuid references public.other_people (id) on delete set null,
  add column if not exists other_cents bigint check (other_cents >= 0);
create index if not exists transactions_other_person_idx on public.transactions (other_person_id) where other_person_id is not null;
