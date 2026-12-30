begin;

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
