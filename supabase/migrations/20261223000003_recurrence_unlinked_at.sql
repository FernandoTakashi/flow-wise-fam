-- Open Finance — preenchido quando o usuário desfaz a ligação de um lançamento
-- do banco com um fixo: o reconhecimento automático não liga esse de novo.
alter table public.transactions
  add column if not exists recurrence_unlinked_at timestamptz;
