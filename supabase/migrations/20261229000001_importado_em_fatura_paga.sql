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
