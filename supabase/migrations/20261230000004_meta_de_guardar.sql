-- Quanto a carteira quer guardar por mês. Vazio = o app sugere 20% da renda fixa.
alter table public.wallet_settings
  add column if not exists save_goal_cents bigint
  check (save_goal_cents is null or save_goal_cents >= 0);
