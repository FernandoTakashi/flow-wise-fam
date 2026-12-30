-- =============================================================================
-- Migrações pendentes 20260908000002..000006 + 20260909000001 consolidadas.
-- Rode UMA vez no SQL Editor do Supabase. Seguro re-rodar.
-- =============================================================================
begin;

-- 000002 — recurrences.day = 0 significa "último dia do mês"
alter table public.recurrences drop constraint if exists recurrences_day_check;
alter table public.recurrences
  add constraint recurrences_day_check check (day between 0 and 31);
comment on column public.recurrences.day is '1-31 = dia fixo do mês; 0 = último dia do mês';

-- 000003 — recurrences.variable_amount (valor muda mês a mês)
alter table public.recurrences
  add column if not exists variable_amount boolean not null default false;
comment on column public.recurrences.variable_amount is 'true = valor muda mês a mês; pede confirmação do valor na baixa';
comment on column public.recurrences.autopay is 'informativo: fixo em débito automático; o pagamento ainda é marcado manualmente';

-- 000006 — recurrences.shared (pagamento é gasto compartilhado)
alter table public.recurrences
  add column if not exists shared boolean not null default false;
comment on column public.recurrences.shared is 'true = ao pagar, divide igualmente entre os membros (transaction_splits)';

-- 000004 — backfill de profiles.email a partir de auth.users
update public.profiles p
   set email = u.email
  from auth.users u
 where p.id = u.id
   and (p.email is null or p.email = '')
   and u.email is not null;

-- 000005 — RPC de convite por e-mail (versão robusta)
create or replace function public.find_user_id_by_email(p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_name text;
  v_mail text := lower(trim(p_email));
begin
  select id into v_id from public.profiles where lower(email) = v_mail limit 1;
  if v_id is not null then
    return v_id;
  end if;

  select u.id,
         coalesce(
           u.raw_user_meta_data ->> 'full_name',
           u.raw_user_meta_data ->> 'name',
           split_part(u.email, '@', 1)
         )
    into v_id, v_name
    from auth.users u
   where lower(u.email) = v_mail
   limit 1;

  if v_id is not null then
    insert into public.profiles (id, name, email)
    values (v_id, coalesce(v_name, ''), v_mail)
    on conflict (id) do update set email = excluded.email;
  end if;

  return v_id;
end;
$$;

revoke all on function public.find_user_id_by_email(text) from public, anon;
grant execute on function public.find_user_id_by_email(text) to authenticated;

-- 20260909000001 — recurrences: parcelamento / empréstimo
alter table public.recurrences
  add column if not exists installments_total smallint,
  add column if not exists installments_done  smallint not null default 0;
alter table public.recurrences drop constraint if exists recurrences_installments_chk;
alter table public.recurrences
  add constraint recurrences_installments_chk
  check (
    (installments_total is null)
    or (installments_total >= 1 and installments_done >= 0 and installments_done < installments_total)
  );
comment on column public.recurrences.installments_total is 'total de parcelas do empréstimo/parcelamento; null = recorrência sem fim';
comment on column public.recurrences.installments_done  is 'parcelas já pagas antes do cadastro (empréstimo em andamento)';

-- 20260910000001 — criação de carteira num RPC atômico
-- (corrige "new row violates row-level security policy for table wallets")
create or replace function public.create_wallet(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  w   uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;

  insert into public.wallets (name, created_by)
  values (coalesce(nullif(btrim(p_name), ''), 'Nova carteira'), uid)
  returning id into w;

  insert into public.wallet_members (wallet_id, user_id, role)
  values (w, uid, 'owner');

  perform public.seed_wallet(w);

  return w;
end;
$$;

grant execute on function public.create_wallet(text) to authenticated;

-- 20260910000002 — gasto fixo contado duas vezes (dedupe + índice único)
with ranked as (
  select id,
         row_number() over (
           partition by recurrence_id, date
           order by (status = 'cleared') desc, created_at asc
         ) as rn
  from public.transactions
  where recurrence_id is not null
)
delete from public.transactions t
using ranked r
where t.id = r.id and r.rn > 1;

create unique index if not exists transactions_recurrence_occurrence_uniq
  on public.transactions (recurrence_id, date)
  where recurrence_id is not null;

-- 20260910000003 — âncora estável da ocorrência (occ_month/occ_year); `date` passa
-- a ser o dia real da baixa (corrige salário recebido antes do vencimento sumindo)
alter table public.transactions
  add column if not exists occ_month smallint,
  add column if not exists occ_year  smallint;

update public.transactions
   set occ_month = extract(month from date)::smallint,
       occ_year  = extract(year  from date)::smallint
 where recurrence_id is not null and occ_month is null;

with ranked as (
  select id,
         row_number() over (
           partition by recurrence_id, occ_year, occ_month
           order by (status = 'cleared') desc, created_at asc
         ) as rn
  from public.transactions
  where recurrence_id is not null
)
delete from public.transactions t using ranked r
where t.id = r.id and r.rn > 1;

drop index if exists transactions_recurrence_occurrence_uniq;
create unique index transactions_recurrence_occurrence_uniq
  on public.transactions (recurrence_id, occ_year, occ_month)
  where recurrence_id is not null;

-- 20260910000004 — limites rígidos: sem estourar o limite do cartão e sem
-- deixar conta de dinheiro negativa (enforçado por trigger). Escape hatch:
-- set local carewallet.skip_checks = 'on'.
create or replace function public.enforce_spend_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  acc         public.accounts;
  v_committed bigint;
  v_balance   bigint;
begin
  if coalesce(current_setting('carewallet.skip_checks', true), '') = 'on' then
    return new;
  end if;
  if new.status <> 'cleared' then
    return new;
  end if;
  if not (
    tg_op = 'INSERT'
    or new.amount_cents > old.amount_cents
    or new.account_id  <> old.account_id
    or old.status <> 'cleared'
  ) then
    return new;
  end if;

  select * into acc from public.accounts where id = new.account_id;
  if not found then
    return new;
  end if;

  if acc.kind = 'card' and new.kind = 'expense' and acc.credit_limit_cents is not null then
    select coalesce(sum(t.amount_cents), 0) into v_committed
      from public.transactions t
      join public.card_invoices ci on ci.id = t.card_invoice_id
     where t.account_id = new.account_id
       and t.kind = 'expense'
       and ci.status <> 'paid'
       and t.id <> new.id;
    if v_committed + new.amount_cents > acc.credit_limit_cents then
      raise exception 'Limite do cartão % excedido — livre: R$ %.',
        acc.name, round((acc.credit_limit_cents - v_committed) / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  if acc.kind <> 'card' and new.kind in ('expense', 'transfer') then
    select acc.opening_balance_cents
         + coalesce(sum(case when t.kind = 'income' then t.amount_cents else -t.amount_cents end), 0)
      into v_balance
      from public.transactions t
     where t.account_id = new.account_id
       and t.status = 'cleared'
       and t.id <> new.id;
    if v_balance - new.amount_cents < 0 then
      raise exception 'Saldo insuficiente em % — disponível: R$ %.',
        acc.name, round(v_balance / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_transactions_spend_limits on public.transactions;
create trigger trg_transactions_spend_limits
  before insert or update on public.transactions
  for each row execute function public.enforce_spend_limits();

-- 20260910000005 — "gasto compartilhado" vira marcador ("foi dos dois juntos"),
-- não gera mais divisão automática (acerto de contas fica como feature separada)
alter table public.transactions
  add column if not exists shared boolean not null default false;
update public.transactions
   set shared = true
 where shared = false
   and id in (select distinct transaction_id from public.transaction_splits);
delete from public.transaction_splits;

-- 20260910000006 — onboarding no cadastro não derruba o signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_wallet uuid;
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    new.email
  )
  on conflict (id) do update set email = coalesce(excluded.email, public.profiles.email);

  begin
    insert into public.wallets (name, created_by)
    values ('Minha Carteira', new.id)
    returning id into new_wallet;
    insert into public.wallet_members (wallet_id, user_id, role)
    values (new_wallet, new.id, 'owner');
    perform public.seed_wallet(new_wallet);
  exception when others then
    raise warning 'handle_new_user: falha no onboarding de % — %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

-- 20260911000001 — estado do onboarding guiado (wizard + dicas por página),
-- por pessoa (fica no perfil, não na carteira)
alter table public.profiles
  add column if not exists onboarding jsonb not null default '{}'::jsonb;
comment on column public.profiles.onboarding is
  'Progresso do onboarding guiado: { wizardDone: bool, tips: { <pageKey>: bool } }';

-- 20260917000001 — "Dividir": módulo de despesa em grupo, apartado da carteira
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_wallet uuid;
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(new.email, '@', 1)
    ),
    new.email
  )
  on conflict (id) do update set email = coalesce(excluded.email, public.profiles.email);

  if coalesce(new.is_anonymous, false) then
    return new;
  end if;

  begin
    insert into public.wallets (name, created_by)
    values ('Minha Carteira', new.id)
    returning id into new_wallet;
    insert into public.wallet_members (wallet_id, user_id, role)
    values (new_wallet, new.id, 'owner');
    perform public.seed_wallet(new_wallet);
  exception when others then
    raise warning 'handle_new_user: falha no onboarding de % — %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

create table if not exists public.split_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_by uuid references public.profiles (id) on delete set null,
  archived   boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.split_members (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.split_groups (id) on delete cascade,
  user_id          uuid references public.profiles (id) on delete set null,
  telegram_user_id bigint,
  display_name     text not null,
  left_at          timestamptz,
  created_at       timestamptz not null default now(),
  constraint split_members_one_identity check (user_id is null or telegram_user_id is null)
);
create unique index if not exists split_members_group_user_uniq
  on public.split_members (group_id, user_id) where user_id is not null;
create unique index if not exists split_members_group_tg_uniq
  on public.split_members (group_id, telegram_user_id) where telegram_user_id is not null;

create table if not exists public.split_invites (
  id         uuid primary key default gen_random_uuid(),
  group_id   uuid not null references public.split_groups (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.split_chat_links (
  id          uuid primary key default gen_random_uuid(),
  provider    text not null default 'telegram',
  external_id text not null,
  group_id    uuid not null references public.split_groups (id) on delete cascade,
  created_at  timestamptz not null default now(),
  unique (provider, external_id)
);

create table if not exists public.split_expenses (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.split_groups (id) on delete cascade,
  description  text not null default '',
  amount_cents bigint not null check (amount_cents > 0),
  paid_by      uuid not null references public.split_members (id) on delete restrict,
  date         date not null,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.split_shares (
  id          uuid primary key default gen_random_uuid(),
  expense_id  uuid not null references public.split_expenses (id) on delete cascade,
  member_id   uuid not null references public.split_members (id) on delete cascade,
  share_cents bigint not null check (share_cents >= 0),
  unique (expense_id, member_id)
);

create table if not exists public.split_payments (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.split_groups (id) on delete cascade,
  from_member  uuid not null references public.split_members (id) on delete restrict,
  to_member    uuid not null references public.split_members (id) on delete restrict,
  amount_cents bigint not null check (amount_cents > 0),
  date         date not null,
  note         text,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  constraint split_payments_distinct_members check (from_member <> to_member)
);

create table if not exists public.split_pending (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.split_groups (id) on delete cascade,
  telegram_user_id bigint not null,
  kind             text not null,
  payload          jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index if not exists split_pending_lookup_idx on public.split_pending (group_id, telegram_user_id);

create index if not exists split_members_group_idx  on public.split_members (group_id) where left_at is null;
create index if not exists split_expenses_group_idx on public.split_expenses (group_id, date);
create index if not exists split_shares_member_idx  on public.split_shares (member_id);
create index if not exists split_payments_group_idx on public.split_payments (group_id);
create index if not exists split_invites_group_idx  on public.split_invites (group_id) where revoked_at is null;

create or replace function public.is_split_group_member(g uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.split_members m
    where m.group_id = g and m.user_id = auth.uid() and m.left_at is null
  );
$$;

alter table public.split_groups     enable row level security;
alter table public.split_members    enable row level security;
alter table public.split_invites    enable row level security;
alter table public.split_chat_links enable row level security;
alter table public.split_expenses   enable row level security;
alter table public.split_shares     enable row level security;
alter table public.split_payments   enable row level security;

drop policy if exists split_groups_read on public.split_groups;
create policy split_groups_read on public.split_groups
  for select using (public.is_split_group_member(id) or created_by = auth.uid());

drop policy if exists split_members_read on public.split_members;
create policy split_members_read on public.split_members
  for select using (public.is_split_group_member(group_id));

drop policy if exists split_expenses_read on public.split_expenses;
create policy split_expenses_read on public.split_expenses
  for select using (public.is_split_group_member(group_id));

drop policy if exists split_shares_read on public.split_shares;
create policy split_shares_read on public.split_shares
  for select using (
    exists (select 1 from public.split_expenses e
            where e.id = expense_id and public.is_split_group_member(e.group_id))
  );

drop policy if exists split_payments_read on public.split_payments;
create policy split_payments_read on public.split_payments
  for select using (public.is_split_group_member(group_id));

-- 20260917000002 — corrige "Database error creating anonymous user":
-- profiles.name é not null, e pra usuário anônimo new.email é NULL, então
-- split_part(NULL, '@', 1) também virava NULL e o INSERT falhava.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_wallet uuid;
begin
  insert into public.profiles (id, name, email)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Convidado'
    ),
    new.email
  )
  on conflict (id) do update set email = coalesce(excluded.email, public.profiles.email);

  if coalesce(new.is_anonymous, false) then
    return new;
  end if;

  begin
    insert into public.wallets (name, created_by)
    values ('Minha Carteira', new.id)
    returning id into new_wallet;
    insert into public.wallet_members (wallet_id, user_id, role)
    values (new_wallet, new.id, 'owner');
    perform public.seed_wallet(new_wallet);
  exception when others then
    raise warning 'handle_new_user: falha no onboarding de % — %', new.id, sqlerrm;
  end;

  return new;
end;
$$;

-- 20260917000003 — corrige nome do criador do grupo do Dividir: entrava
-- fixo como 'Você', que aparecia igual pra todo mundo do grupo (não só pra
-- quem criou). Preenche com o nome real do perfil.
update public.split_members sm
set display_name = p.name
from public.profiles p
where sm.user_id = p.id
  and sm.display_name = 'Você'
  and coalesce(p.name, '') <> '';

-- 20260917000004 — convite individual do Telegram gerado a partir do app:
-- guarda "esse link do Telegram é dessa pessoa" pra ligar a conta sem
-- criar um split_members duplicado quando ela entra no grupo do Telegram.
create table public.split_telegram_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.split_groups(id) on delete cascade,
  member_id uuid not null references public.split_members(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  invite_link text not null unique,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index split_telegram_invites_link_idx on public.split_telegram_invites (invite_link);
alter table public.split_telegram_invites enable row level security;

-- 20260918000001 — mudar o nome em Ajustes agora reflete no Split CaRe:
-- split_members.display_name é uma foto tirada na entrada no grupo, sem
-- isso nunca acompanhava mudança de nome pra quem já estava dentro.
create or replace function public.sync_profile_name_to_split_members()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    update public.split_members
    set display_name = new.name
    where user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_profile_name_change on public.profiles;
create trigger on_profile_name_change
  after update of name on public.profiles
  for each row
  execute function public.sync_profile_name_to_split_members();

-- 20260918000002 — backfill de uma vez só: alinha o que já estava
-- desatualizado (nome mudou em Ajustes antes do gatilho acima existir).
update public.split_members sm
set display_name = p.name
from public.profiles p
where sm.user_id = p.id
  and sm.display_name is distinct from p.name
  and coalesce(p.name, '') <> '';

-- 20260922000001 — gap de segurança: split_pending nunca teve RLS
-- habilitado (ficou de fora da migração original do Dividir). Sem RLS, as
-- permissões padrão de tabela valem direto, diferente de split_invites/
-- split_chat_links/split_telegram_invites (que também não têm policy, mas
-- têm RLS habilitado, e aí o Postgres nega tudo por padrão).
alter table public.split_pending enable row level security;

-- 20260930000001 — Orçamento 50/30/20: grupo (necessidade/desejo) por
-- categoria + valor mensal destinado. Categoria com recorrência fixa ativa
-- vira "necessidade" automaticamente no cálculo do front (src/core/budget.ts);
-- a coluna abaixo só importa pras categorias sem recorrência.
alter table public.categories
  add column if not exists budget_group text check (budget_group in ('necessidade', 'desejo'));

create table if not exists public.category_budgets (
  id           uuid primary key default gen_random_uuid(),
  wallet_id    uuid not null references public.wallets (id) on delete cascade,
  category_id  uuid not null references public.categories (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (wallet_id, category_id)
);

create index if not exists category_budgets_wallet_idx on public.category_budgets (wallet_id);

alter table public.category_budgets enable row level security;

drop policy if exists category_budgets_members on public.category_budgets;
create policy category_budgets_members on public.category_budgets
  for all using (public.is_wallet_member(wallet_id)) with check (public.is_wallet_member(wallet_id));

-- 20261001000001 — permite transações de R$0,00 (fixo não lançado que você já
-- sabe que não vai pagar/receber esse mês — sem isso, a ocorrência fica
-- pendente pra sempre e a projeção cumulativa carrega o erro pros próximos
-- meses). A validação de "> 0 pra lançamento normal" continua só na aplicação.
alter table public.transactions drop constraint if exists transactions_amount_cents_check;
alter table public.transactions add constraint transactions_amount_cents_check check (amount_cents >= 0);

-- 20261001000002 — transferência genérica entre contas: a direção (quem
-- credita/debita) passa a vir do dado (transfer_credit), não do tipo da
-- conta. Backfill: toda transferência existente é pagamento de fatura, e a
-- perna no cartão sempre credita.
alter table public.transactions
  add column if not exists transfer_credit boolean not null default false;

update public.transactions set transfer_credit = true
 where kind = 'transfer' and account_id in (select id from public.accounts where kind = 'card');

create or replace function public.enforce_spend_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  acc         public.accounts;
  v_committed bigint;
  v_balance   bigint;
begin
  if coalesce(current_setting('carewallet.skip_checks', true), '') = 'on' then
    return new;
  end if;
  if new.status <> 'cleared' then
    return new;
  end if;
  if not (
    tg_op = 'INSERT'
    or new.amount_cents > old.amount_cents
    or new.account_id  <> old.account_id
    or old.status <> 'cleared'
  ) then
    return new;
  end if;

  select * into acc from public.accounts where id = new.account_id;
  if not found then
    return new;
  end if;

  if acc.kind = 'card' and new.kind = 'expense' and acc.credit_limit_cents is not null then
    select coalesce(sum(t.amount_cents), 0) into v_committed
      from public.transactions t
      join public.card_invoices ci on ci.id = t.card_invoice_id
     where t.account_id = new.account_id
       and t.kind = 'expense'
       and ci.status <> 'paid'
       and t.id <> new.id;
    if v_committed + new.amount_cents > acc.credit_limit_cents then
      raise exception 'Limite do cartão % excedido — livre: R$ %.',
        acc.name, round((acc.credit_limit_cents - v_committed) / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  if acc.kind <> 'card' and (new.kind = 'expense' or (new.kind = 'transfer' and not new.transfer_credit)) then
    select acc.opening_balance_cents
         + coalesce(sum(
             case when t.kind = 'income' then t.amount_cents
                  when t.kind = 'transfer' and t.transfer_credit then t.amount_cents
                  else -t.amount_cents
             end), 0)
      into v_balance
      from public.transactions t
     where t.account_id = new.account_id
       and t.status = 'cleared'
       and t.id <> new.id;
    if v_balance - new.amount_cents < 0 then
      raise exception 'Saldo insuficiente em % — disponível: R$ %.',
        acc.name, round(v_balance / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

-- 20261002000001 — Orçamento 50/30/20: cada lançamento pode sobrescrever o
-- grupo da categoria (ex.: Uber pro trabalho = necessidade; Uber pra balada
-- = desejo, mesma categoria "Transporte"). null = usa o padrão da categoria.
alter table public.transactions
  add column if not exists budget_group text check (budget_group in ('necessidade', 'desejo'));

-- 20261118000001 — Open Finance (Pluggy), Fase 1 só leitura: conexões
-- (items) e contas do banco, que podem ser ligadas a uma conta da carteira
-- pra conferir saldo. Escrita só pelo backend; o cliente só lê.
create table if not exists public.bank_connections (
  id                 uuid primary key default gen_random_uuid(),
  wallet_id          uuid not null references public.wallets (id) on delete cascade,
  provider           text not null default 'pluggy' check (provider in ('pluggy')),
  external_item_id   text not null,
  status             text,
  execution_status   text,
  consent_expires_at timestamptz,
  last_synced_at     timestamptz,
  error_code         text,
  created_by         uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (provider, external_item_id)
);
create index if not exists bank_connections_wallet_idx on public.bank_connections (wallet_id);

create table if not exists public.bank_accounts (
  id                  uuid primary key default gen_random_uuid(),
  wallet_id           uuid not null references public.wallets (id) on delete cascade,
  connection_id       uuid not null references public.bank_connections (id) on delete cascade,
  external_account_id text not null unique,
  name                text not null,
  type                text not null check (type in ('BANK', 'CREDIT')),
  subtype             text,
  number              text,
  balance_cents       bigint,
  credit_limit_cents  bigint,
  available_cents     bigint,
  due_date            date,
  account_id          uuid unique references public.accounts (id) on delete set null,
  refreshed_at        timestamptz,
  created_at          timestamptz not null default now()
);
create index if not exists bank_accounts_wallet_idx on public.bank_accounts (wallet_id);

alter table public.bank_connections enable row level security;
alter table public.bank_accounts enable row level security;

drop policy if exists bank_connections_read on public.bank_connections;
create policy bank_connections_read on public.bank_connections
  for select using (public.is_wallet_member(wallet_id));
drop policy if exists bank_accounts_read on public.bank_accounts;
create policy bank_accounts_read on public.bank_accounts
  for select using (public.is_wallet_member(wallet_id));

-- 20261118000002 — importação do banco: id externo do lançamento (dedupe),
-- data de corte por conta e lançamento importado fora dos limites do app
-- (o banco já aprovou). Corpo de enforce_spend_limits igual ao de
-- 20261001000002, só com o desvio de source = 'import'.
alter table public.transactions
  add column if not exists external_source text,
  add column if not exists external_id text;
create unique index if not exists transactions_external_uidx
  on public.transactions (external_source, external_id)
  where external_id is not null;

alter table public.bank_accounts
  add column if not exists import_from date,
  add column if not exists last_import_at timestamptz;

create or replace function public.enforce_spend_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  acc         public.accounts;
  v_committed bigint;
  v_balance   bigint;
begin
  if coalesce(current_setting('carewallet.skip_checks', true), '') = 'on' then
    return new;
  end if;
  if new.source = 'import' then
    return new;
  end if;
  if new.status <> 'cleared' then
    return new;
  end if;
  if not (
    tg_op = 'INSERT'
    or new.amount_cents > old.amount_cents
    or new.account_id  <> old.account_id
    or old.status <> 'cleared'
  ) then
    return new;
  end if;

  select * into acc from public.accounts where id = new.account_id;
  if not found then
    return new;
  end if;

  if acc.kind = 'card' and new.kind = 'expense' and acc.credit_limit_cents is not null then
    select coalesce(sum(t.amount_cents), 0) into v_committed
      from public.transactions t
      join public.card_invoices ci on ci.id = t.card_invoice_id
     where t.account_id = new.account_id
       and t.kind = 'expense'
       and ci.status <> 'paid'
       and t.id <> new.id;
    if v_committed + new.amount_cents > acc.credit_limit_cents then
      raise exception 'Limite do cartão % excedido — livre: R$ %.',
        acc.name, round((acc.credit_limit_cents - v_committed) / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  if acc.kind <> 'card' and (new.kind = 'expense' or (new.kind = 'transfer' and not new.transfer_credit)) then
    select acc.opening_balance_cents
         + coalesce(sum(
             case when t.kind = 'income' then t.amount_cents
                  when t.kind = 'transfer' and t.transfer_credit then t.amount_cents
                  else -t.amount_cents
             end), 0)
      into v_balance
      from public.transactions t
     where t.account_id = new.account_id
       and t.status = 'cleared'
       and t.id <> new.id;
    if v_balance - new.amount_cents < 0 then
      raise exception 'Saldo insuficiente em % — disponível: R$ %.',
        acc.name, round(v_balance / 100.0, 2)
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

-- 20261118000003 — credenciais da Pluggy por pessoa (cada titular tem a
-- própria aplicação no Meu Pluggy). Secret cifrado no backend; sem policy:
-- o cliente não lê nem escreve.
create table if not exists public.pluggy_credentials (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null unique references public.profiles (id) on delete cascade,
  client_id         text not null,
  secret_ciphertext text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
alter table public.pluggy_credentials enable row level security;

alter table public.bank_connections
  add column if not exists credential_id uuid references public.pluggy_credentials (id) on delete set null;

-- 20261118000004 — regra aprendida pra ligar lançamento do banco ao fixo
-- (gravada na 1ª baixa manual; depois a importação liga sozinha)
alter table public.recurrences
  add column if not exists match_text text;

-- 20261223000001
-- Open Finance — categoria automática. Preenchido = o usuário escolheu a
-- categoria deste lançamento (a importação nunca sobrescreve e aprende com ela);
-- nulo = categoria automática.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'transactions' and column_name = 'category_user_at'
  ) then
    alter table public.transactions add column category_user_at timestamptz;
    -- quem já categorizou um lançamento do banco escolheu na mão
    -- (meses fechados ficam de fora: o gatilho barraria a atualização)
    update public.transactions set category_user_at = now()
     where source = 'import' and category_id is not null and recurrence_id is null
       and not exists (
         select 1 from public.period_locks l
          where l.wallet_id = transactions.wallet_id
            and l.ref_year = transactions.ref_year and l.ref_month = transactions.ref_month);
  end if;
end $$;

-- 20261223000002
-- Fatura fechada/paga continua travada pra valor, data, conta, tipo e situação,
-- mas a classificação do lançamento pode mudar (categoria automática do Open
-- Finance e correção feita pelo usuário). Mês fechado segue travado por inteiro.
create or replace function public.enforce_period_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  row_new public.transactions;
  row_old public.transactions;
begin
  if (tg_op = 'DELETE') then
    row_old := old;
  elsif (tg_op = 'INSERT') then
    row_new := new;
  else
    row_new := new;
    row_old := old;
  end if;

  -- mês fechado (estado novo e/ou antigo)
  if row_new.wallet_id is not null and exists (
    select 1 from public.period_locks pl
     where pl.wallet_id = row_new.wallet_id
       and pl.ref_year  = row_new.ref_year
       and pl.ref_month = row_new.ref_month
  ) then
    raise exception 'Período %/% está fechado nesta carteira. Reabra o mês para editar.',
      row_new.ref_month, row_new.ref_year using errcode = '23514';
  end if;

  if row_old.wallet_id is not null and exists (
    select 1 from public.period_locks pl
     where pl.wallet_id = row_old.wallet_id
       and pl.ref_year  = row_old.ref_year
       and pl.ref_month = row_old.ref_month
  ) then
    raise exception 'Período %/% está fechado nesta carteira. Reabra o mês para editar.',
      row_old.ref_month, row_old.ref_year using errcode = '23514';
  end if;

  -- fatura fechada/paga (só barra compras/receitas; transferências de pagamento passam).
  -- Mudar só a classificação (categoria, responsável, nota, fixo…) não altera a
  -- fatura, então é livre: o que trava é valor, data, conta, tipo e situação.
  if row_new.card_invoice_id is not null and coalesce(row_new.kind, '') <> 'transfer'
     and not (tg_op = 'UPDATE'
       and row_new.card_invoice_id is not distinct from row_old.card_invoice_id
       and row_new.account_id   is not distinct from row_old.account_id
       and row_new.kind         is not distinct from row_old.kind
       and row_new.amount_cents is not distinct from row_old.amount_cents
       and row_new.date         is not distinct from row_old.date
       and row_new.status       is not distinct from row_old.status)
  then
    if exists (
      select 1 from public.card_invoices ci
       where ci.id = row_new.card_invoice_id and ci.status <> 'open'
    ) then
      raise exception 'Fatura fechada ou paga. Reabra a fatura para lançar nela.'
        using errcode = '23514';
    end if;
  end if;

  if (tg_op = 'DELETE') then return old; else return new; end if;
end;
$$;

-- 20261223000003
-- Open Finance — preenchido quando o usuário desfaz a ligação de um lançamento
-- do banco com um fixo: o reconhecimento automático não liga esse de novo.
alter table public.transactions
  add column if not exists recurrence_unlinked_at timestamptz;

-- 20261229000001
-- Open Finance — compra importada entra mesmo com a fatura já fechada/paga: o
-- banco é a fonte da verdade e pode mandar a compra depois do pagamento. Continua
-- travado o que é manual, e mês fechado segue travado por inteiro.
create or replace function public.enforce_period_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  row_new public.transactions;
  row_old public.transactions;
begin
  if (tg_op = 'DELETE') then
    row_old := old;
  elsif (tg_op = 'INSERT') then
    row_new := new;
  else
    row_new := new;
    row_old := old;
  end if;

  -- mês fechado (estado novo e/ou antigo)
  if row_new.wallet_id is not null and exists (
    select 1 from public.period_locks pl
     where pl.wallet_id = row_new.wallet_id
       and pl.ref_year  = row_new.ref_year
       and pl.ref_month = row_new.ref_month
  ) then
    raise exception 'Período %/% está fechado nesta carteira. Reabra o mês para editar.',
      row_new.ref_month, row_new.ref_year using errcode = '23514';
  end if;

  if row_old.wallet_id is not null and exists (
    select 1 from public.period_locks pl
     where pl.wallet_id = row_old.wallet_id
       and pl.ref_year  = row_old.ref_year
       and pl.ref_month = row_old.ref_month
  ) then
    raise exception 'Período %/% está fechado nesta carteira. Reabra o mês para editar.',
      row_old.ref_month, row_old.ref_year using errcode = '23514';
  end if;

  -- fatura fechada/paga (só barra compras/receitas; transferências de pagamento passam).
  -- Mudar só a classificação (categoria, responsável, nota, fixo…) não altera a
  -- fatura, então é livre: o que trava é valor, data, conta, tipo e situação.
  if row_new.card_invoice_id is not null and coalesce(row_new.kind, '') <> 'transfer'
     -- o que vem do banco entra sempre: a compra pode chegar depois do pagamento da fatura
     and coalesce(row_new.source, '') <> 'import'
     and not (tg_op = 'UPDATE'
       and row_new.card_invoice_id is not distinct from row_old.card_invoice_id
       and row_new.account_id   is not distinct from row_old.account_id
       and row_new.kind         is not distinct from row_old.kind
       and row_new.amount_cents is not distinct from row_old.amount_cents
       and row_new.date         is not distinct from row_old.date
       and row_new.status       is not distinct from row_old.status)
  then
    if exists (
      select 1 from public.card_invoices ci
       where ci.id = row_new.card_invoice_id and ci.status <> 'open'
    ) then
      raise exception 'Fatura fechada ou paga. Reabra a fatura para lançar nela.'
        using errcode = '23514';
    end if;
  end if;

  if (tg_op = 'DELETE') then return old; else return new; end if;
end;
$$;

-- 20261229000002_investimentos_do_banco.sql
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

-- ==== 20261230000001_faturas_do_banco.sql ====
-- Open Finance — a fatura do cartão segue o banco: fechamento, vencimento, total e
-- quanto já foi pago vêm da fatura publicada por ele. Enquanto a fatura está aberta
-- (o banco ainda não publicou), total e pagamento antecipado são calculados na importação.
alter table public.card_invoices
  add column if not exists bank_bill_id     text,
  add column if not exists bank_total_cents bigint,
  add column if not exists bank_paid_cents  bigint;

-- bandeira e categoria do cartão (VISA/MASTERCARD, GOLD/BLACK…), pra desenhar o cartão certo
alter table public.bank_accounts
  add column if not exists card_brand text,
  add column if not exists card_level text;

-- ==== 20261230000002_mes_da_fatura.sql ====
-- Mês da fatura: a que vence até o dia 14 é paga com o dinheiro do mês anterior e passa
-- a pertencer a ele; daí em diante, ao mês em que vence. Antes valia o mês de fechamento,
-- e um cartão que fecha dia 3 e vence dia 10 ficava um mês à frente dos outros.
-- Pode rodar de novo: só mexe em fatura que ainda está na regra antiga.
create temp table fatura_mes on commit drop as
select i.id, (make_date(i.ref_year, i.ref_month, 1) + (r.shift || ' month')::interval)::date as ref
  from public.card_invoices i
  join public.accounts a on a.id = i.account_id
  cross join lateral (select case
    when a.due_day <= 14 and a.due_day > a.closing_day
     and date_trunc('month', i.due_date) = make_date(i.ref_year, i.ref_month, 1) then -1
    when a.due_day > 14 and a.due_day <= a.closing_day
     and date_trunc('month', i.due_date) = make_date(i.ref_year, i.ref_month, 1) + interval '1 month' then 1
  end as shift) r
 where r.shift is not null;

-- em dois passos, senão uma fatura esbarra na vizinha que ainda não andou
update public.card_invoices i
   set ref_month = extract(month from f.ref), ref_year = extract(year from f.ref) + 1000
  from fatura_mes f where f.id = i.id;
update public.card_invoices i set ref_year = ref_year - 1000
  from fatura_mes f where f.id = i.id;

update public.transactions t set ref_month = i.ref_month, ref_year = i.ref_year
  from public.card_invoices i join fatura_mes f on f.id = i.id
 where t.card_invoice_id = i.id;

commit;
