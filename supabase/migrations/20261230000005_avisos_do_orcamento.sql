-- O bot passa a mandar avisos que não são de uma conta fixa (resumo da semana, teto do dia a
-- dia): esses ficam registrados sem recurrence_id, no máximo um de cada tipo por dia.
alter table public.notification_log alter column recurrence_id drop not null;

create unique index if not exists notification_log_wallet_day
  on public.notification_log (wallet_id, kind, sent_on)
  where recurrence_id is null;
