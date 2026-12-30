-- Ícone escolhido pra conta fixa. Vazio = o app escolhe pelo nome.
alter table public.recurrences
  add column if not exists icon text;
