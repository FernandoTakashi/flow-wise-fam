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
