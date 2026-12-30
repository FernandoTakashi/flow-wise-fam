-- O saldo que já existia com a pessoa no dia em que a conta começa:
-- positivo = dinheiro dela guardado com a gente, negativo = ela já devia.
alter table public.other_people
  add column if not exists opening_cents bigint not null default 0;
